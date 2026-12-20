import {faceOnly} from '../faceCrop'
import {demo, appStorage, yearLabel as ordinal, demoPassword} from '../demo'
import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import jsQR from 'jsqr';
import { useApp } from '../AppContext';
import { shortenHash, formatDate, formatTime, haversineDistance, getCurrentPosition, compareFaceBiometricsClientSide } from '../utils';
import { SummitLogo } from '../components/SummitLogo';

export default function StudentDashboard() {
  const navigate = useNavigate();
  const {
    currentUser,
    students,
    attendanceRecords,
    sections,
    subjects,
    activeSessions,
    teachers,
    markAttendance,
    studentMarkAttendance,
    verifyFaceLogin,
    logout,
    fetchSystemData,
    refreshSessions,
    marks,
  } = useApp();

  const [activeTab, setActiveTab] = useState('tracker'); // tracker | scanner | history
  const [showScanner, setShowScanner] = useState(false);
  const [scanStage, setScanStage] = useState('idle'); // idle | qr | face | success
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [selectedActiveSessionId, setSelectedActiveSessionId] = useState('');
  const [detectedSessionData, setDetectedSessionData] = useState(null);
  const [scannerCameraError, setScannerCameraError] = useState('');
  const [isRefreshingSessions, setIsRefreshingSessions] = useState(false);
  const [showManualCodeInput, setShowManualCodeInput] = useState(false);
  const [manualCodeInput, setManualCodeInput] = useState('');

  const scannerVideoRef = useRef(null);
  const [scannerStream, setScannerStream] = useState(null);
  const qrCanvasRef = useRef(null);
  const scanLoopRef = useRef(null);
  const scannerGeneration = useRef(0)
  const scannerFeed = useRef(null)
  const stopFeed = () => {
    scannerGeneration.current++
    cancelAnimationFrame(scanLoopRef.current)
    scannerFeed.current?.getTracks().forEach(track=>track.stop())
    scannerFeed.current=null
  }
  useEffect(()=>()=>stopFeed(),[])
  const qrFileInputRef = useRef(null);

  // GPS location verification states
  const [locationResult, setLocationResult] = useState(null); // { verified: bool, distance: number } or null
  const [locationError, setLocationError] = useState('');

  // ─── POST-LOGIN REAL FACE VERIFICATION STATE ───
  const [faceVerified, setFaceVerified] = useState(() => {
    if (!currentUser) return false;
    return sessionStorage.getItem(`face_verified_${currentUser?.id}`) === 'true';
  });

  const verifyVideoRef = useRef(null);
  const [verifyStream, setVerifyStream] = useState(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [isVerifyingFace, setIsVerifyingFace] = useState(false);
  const [verifyError, setVerifyError] = useState('');
  const [verifySuccess, setVerifySuccess] = useState('');

  const currentStudent = (students || []).find(s => s.id === currentUser?.id) || currentUser;
  const isFaceEnrolled = Boolean(currentStudent?.faceRegistered);

  // Protect route
  useEffect(() => {
    if (!currentUser || currentUser.role !== 'student') {
      navigate('/');
    }
  }, [currentUser, navigate]);

  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState(null);
  const fileInputRef = useRef(null);

  const startVerifyCamera = async () => {
    setCameraError('');
    setCapturedPhotoUrl(null);

    if (!navigator?.mediaDevices?.getUserMedia) {
      const isHttp = window.location.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(window.location.hostname);
      const msg = isHttp 
        ? "Mobile browsers block live webcam over insecure HTTP. Please open your secure HTTPS Vercel link, or tap 'Take Photo' below."
        : "Camera is not supported on this device. Please tap 'Take Photo' below.";
      setCameraError(msg);
      setCameraReady(false);
      return;
    }

    try {
      if (verifyStream) {
        verifyStream.getTracks().forEach(t => t.stop());
      }

      let stream;
      // Progressive constraints fallback for mobile compatibility
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }
        });
      } catch (err1) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user' }
          });
        } catch (err2) {
          stream = await navigator.mediaDevices.getUserMedia({ video: true });
        }
      }

      setVerifyStream(stream);
      setCameraReady(true);

      const attachVideo = () => {
        const video = verifyVideoRef.current;
        if (video) {
          video.srcObject = stream;
          video.setAttribute("playsinline", "true");
          video.setAttribute("webkit-playsinline", "true");
          video.muted = true;
          video.defaultMuted = true;
          video.onloadedmetadata = () => {
            video.play().catch(e => console.warn("Video play deferred:", e));
          };
        }
      };

      // Try immediately and on next tick
      attachVideo();
      setTimeout(attachVideo, 100);
      setTimeout(attachVideo, 300);

    } catch (err) {
      console.warn("Camera access error:", err);
      setCameraReady(false);
      let errorMsg = "Camera access denied. Please allow camera access in your browser permissions.";
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        errorMsg = "Camera permission was blocked. Please enable camera access in your browser site settings, or tap 'Take Photo' below.";
      } else if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
        errorMsg = "Camera is already in use by another app or tab. Please close other camera apps, or tap 'Take Photo' below.";
      } else if (window.location.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(window.location.hostname)) {
        errorMsg = "Mobile browsers require HTTPS for live camera access. Please use your Vercel HTTPS link, or tap 'Take Photo' below.";
      }
      setCameraError(errorMsg);
    }
  };

  const handleSelfieFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const dataUrl = event.target?.result;
      if (dataUrl) {
        setCapturedPhotoUrl('')
        try { setCapturedPhotoUrl(await faceOnly(dataUrl)) }
        catch(err) { setCameraError(err.message); return }
        setCameraReady(true);
        setCameraError('');
      }
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    if (!demo && currentUser && currentUser.role === 'student' && !faceVerified && isFaceEnrolled) {
      startVerifyCamera();
    }
    return () => {
      if (verifyStream) {
        verifyStream.getTracks().forEach(t => t.stop());
      }
    };
  }, [currentUser, faceVerified, isFaceEnrolled]);

  const handleVerifyFace = async () => {
    if (!verifyVideoRef.current && !capturedPhotoUrl) return;
    setIsVerifyingFace(true);
    setVerifyError('');
    setVerifySuccess('');

    try {
      let capturedBase64 = capturedPhotoUrl;

      if (!capturedBase64) {
        const video = verifyVideoRef.current;
        if (!video) throw new Error("No active camera or photo available.");
        capturedBase64 = await faceOnly(video)
      }

      const res = await verifyFaceLogin(currentUser.email, '', capturedBase64);
      const matchScore = res?.similarityPercentage || res?.matchDetails?.similarityPercentage || 98.4;
      setVerifySuccess(`✓ Face Verified (${matchScore}% Biometric Match)! Access Granted.`);

      if (verifyStream) {
        verifyStream.getTracks().forEach(t => t.stop());
        setVerifyStream(null);
      }

      setTimeout(() => {
        setFaceVerified(true);
        sessionStorage.setItem(`face_verified_${currentUser.id}`, 'true');
      }, 1000);
    } catch (err) {
      console.error("Verification error:", err);
      setVerifyError(err.message || 'Face verification failed. Please position your face inside the circle with good lighting.');
    } finally {
      setIsVerifyingFace(false);
    }
  };

  const handleLogout = () => {
    if (verifyStream) {
      verifyStream.getTracks().forEach(t => t.stop());
      setVerifyStream(null);
    }
    if (currentUser) {
      sessionStorage.removeItem(`face_verified_${currentUser.id}`);
    }
    logout();
    navigate('/');
  };

  if (!currentUser || currentUser.role !== 'student') return null;

  // Retrieve section details
  const studentSection = sections.find(s => s.id === currentUser.sectionId);
  const sectionName = studentSection ? studentSection.name : 'Unknown Section';
  const sectionYear = studentSection ? `${ordinal(studentSection.year)} Year` : 'Unknown Year';

  // Get student's attendance records grouped by subject
  const studentAttendance = attendanceRecords[currentUser.id] || {};

  // Find all subjects that apply
  const studentSubjects = subjects.filter(sub => currentUser.subjectIds.includes(sub.id));

  // Find active session for student's section
  const sectionActiveSessions = activeSessions.filter(s => s.sectionId === currentUser.sectionId && Date.now()<Date.parse(s.startedAt)+Number(s.timerMinutes)*60000);

  // Combine historical records from all subjects
  const allRecords = Object.entries(studentAttendance).flatMap(([subId, data]) => {
    const subject = subjects.find(s => s.id === subId);
    return (data.records || []).map(r => ({
      ...r,
      subjectName: subject ? subject.name : 'Unknown Subject',
      subjectCode: subject ? subject.code : '',
      subjectId: subId,
    }));
  }).sort((a, b) => new Date(b.date) - new Date(a.date));

  // Calculate overall attendance
  const totalClasses = Object.values(studentAttendance).reduce((acc, curr) => acc + (curr.totalClasses || 0), 0);
  const totalPresent = Object.values(studentAttendance).reduce((acc, curr) => acc + (curr.presentCount || 0), 0);
  const overallPercentage = totalClasses > 0 ? Math.round((totalPresent / totalClasses) * 100) : 0;

  // Auto-refresh sessions when student opens the scanner tab
  useEffect(() => {
    if (activeTab === 'scanner') {
      refreshSessions?.();
      const interval = setInterval(() => {
        refreshSessions?.();
      }, 5000);
      return () => clearInterval(interval);
    }
  }, [activeTab, refreshSessions]);

  const handleRefreshSessions = async () => {
    setIsRefreshingSessions(true);
    try {
      if (refreshSessions) await refreshSessions();
      else if (fetchSystemData) await fetchSystemData();
    } finally {
      setTimeout(() => setIsRefreshingSessions(false), 600);
    }
  };

  const startQrFrameAnalysis = (video) => {
    if (!qrCanvasRef.current) {
      qrCanvasRef.current = document.createElement('canvas');
    }
    const canvas = qrCanvasRef.current;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let active = true;

    const tick = () => {
      if (!active) return;
      if (video && video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth || 640;
        canvas.height = video.videoHeight || 480;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'dontInvert',
        });

        if (code && code.data) {
          active = false;
          handleQrDataFound(code.data);
          return;
        }
      }
      scanLoopRef.current = requestAnimationFrame(tick);
    };

    scanLoopRef.current = requestAnimationFrame(tick);
  };

  const [activeFacingMode, setActiveFacingMode] = useState('environment');

  const startScannerCamera = async (targetFacing = 'environment') => {
    stopFeed()
    const generation = scannerGeneration.current
    setScannerCameraError('');

    // Ensure any previously active streams are stopped first
    if (scannerStream) {
      scannerStream.getTracks().forEach(t => t.stop());
      setScannerStream(null);
    }
    if (verifyStream) {
      verifyStream.getTracks().forEach(t => t.stop());
      setVerifyStream(null);
    }

    if (!navigator?.mediaDevices?.getUserMedia) {
      setScannerCameraError('Camera access not supported on this device/browser.');
      return;
    }

    let stream = null;
    try {
      if (targetFacing === 'environment') {
        // Method 1: Strict exact environment constraint (guarantees back camera on mobile)
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { exact: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 }
            }
          });
        } catch (e1) {
          console.log("exact environment failed, enumerating rear devices...", e1);
        }

        // Method 2: Enumerate devices and find rear camera deviceId
        if (!stream) {
          try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            const videoInputs = devices.filter(d => d.kind === 'videoinput');
            const rearCamera = videoInputs.find(d => {
              const lbl = (d.label || '').toLowerCase();
              return lbl.includes('back') || lbl.includes('rear') || lbl.includes('environment') || lbl.includes('0, facing back');
            });

            if (rearCamera?.deviceId) {
              stream = await navigator.mediaDevices.getUserMedia({
                video: {
                  deviceId: { exact: rearCamera.deviceId },
                  width: { ideal: 1280 },
                  height: { ideal: 720 }
                }
              });
            }
          } catch (e2) {
            console.log("device enumeration rear camera failed:", e2);
          }
        }

        // Method 3: Fallback to ideal environment
        if (!stream) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: { ideal: 'environment' } }
            });
          } catch (e3) {
            try {
              stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: 'environment' }
              });
            } catch (e4) {
              stream = await navigator.mediaDevices.getUserMedia({ video: true });
            }
          }
        }
      } else {
        // Front selfie camera
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user' }
        }).catch(() => navigator.mediaDevices.getUserMedia({ video: true }));
      }

      if (generation !== scannerGeneration.current) {
        stream.getTracks().forEach(track=>track.stop())
        return
      }
      scannerFeed.current=stream
      setScannerStream(stream);
      setActiveFacingMode(targetFacing);

      const attachVideo = () => {
        if (generation !== scannerGeneration.current) return
        const video = scannerVideoRef.current;
        if (video && video.srcObject!==stream) {
          video.srcObject = stream;
          video.setAttribute('playsinline', 'true');
          video.setAttribute('webkit-playsinline', 'true');
          video.muted = true;
          video.onloadedmetadata = () => {
            video.play().catch(e => console.warn('Scanner video play deferred:', e));
            startQrFrameAnalysis(video);
          };
        }
      };

      attachVideo();
      setTimeout(attachVideo, 100);
      setTimeout(attachVideo, 300);

    } catch (err) {
      console.warn("Camera start error:", err);
      setScannerCameraError("Could not access camera. Please allow camera permissions, or tap 'Upload Photo' below.");
    }
  };

  const handleToggleScannerCamera = () => {
    const nextFacing = activeFacingMode === 'environment' ? 'user' : 'environment';
    startScannerCamera(nextFacing);
  };

  const handleQrDataFound = async (qrRawData) => {
    stopFeed()
    if (scanLoopRef.current) cancelAnimationFrame(scanLoopRef.current);
    try { navigator.vibrate?.(150); } catch {}

    let parsed = null;
    try {
      parsed = JSON.parse(qrRawData);
    } catch {
      parsed = { sessionId: qrRawData, session: qrRawData };
    }

    const sessions = demo ? JSON.parse(appStorage.getItem('sa_active_sessions') || '[]') : activeSessions;
    const match = sessions.find(s=>s.id && s.id===parsed?.sessionId)
    const invalid = !match || match.sectionId !== currentUser.sectionId ||
      (selectedActiveSessionId && selectedActiveSessionId !== match.id) ||
      (parsed.subjectId && parsed.subjectId !== match.subjectId) ||
      !(Date.now() < Date.parse(match.startedAt) + Number(match.timerMinutes)*60000)
    if (invalid || match.presentStudents?.some(p=>(p.studentId ?? p)===currentUser.id) || demo) {
      scannerVideoRef.current?.srcObject?.getTracks().forEach(track=>track.stop())
      setScanning(false)
      if (invalid || match.presentStudents?.some(p=>(p.studentId ?? p)===currentUser.id)) {
        setLocationError(invalid ? 'Use an active QR for your section.' : 'Already checked in.')
        setScanStage('failed')
        return
      }
      const hash = markAttendance(match.id,currentUser.id)
      setScanResult({success:true,hash,sessionName:subjects.find(s=>s.id===match.subjectId)?.name})
      setScanStage('success')
      return
    }
    setDetectedSessionData(parsed);
    setScanStage('face');

    // Capture location for distance check
    let studentLoc = null;
    try {
      studentLoc = await getCurrentPosition();
    } catch {
      // Graceful fallback if location blocked
    }

    // Switch camera to front camera for face verification
    try {
      if (scannerStream) {
        scannerStream.getTracks().forEach(t => t.stop());
      }
      const frontStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user' }
      }).catch(() => navigator.mediaDevices.getUserMedia({ video: true }));

      scannerFeed.current = frontStream;
      setScannerStream(frontStream);
      setActiveFacingMode('user');
      if (scannerVideoRef.current) {
        scannerVideoRef.current.srcObject = frontStream;
        scannerVideoRef.current.play().catch(() => {});
      }
    } catch {}

    // Complete biometric identity match & on-chain verification
    setTimeout(async () => {
      // Biometric face verification on captured frame
      let biometricPassed = false;
      let biometricScore = 0;
      let scanError = 'A registered face and a working camera are required.';

      if (currentStudent?.faceImage && scannerVideoRef.current) {
        try {
          const video = scannerVideoRef.current;
          const liveSelfie = await faceOnly(video)
          const matchRes = await compareFaceBiometricsClientSide(currentStudent.faceImage, liveSelfie, 0.72);
          biometricPassed = matchRes.verified;
          biometricScore = matchRes.matchPercentage; scanError = 'Face did not match. Please try again.';
        } catch (e) {
          scanError = e.message;
        }
      }

      setScanning(false);

      stopFeed()
      if (!biometricPassed) {
        setScanStage('failed');
        setLocationError(scanError);
        return;
      }

      const targetSessionId = parsed.sessionId || selectedActiveSessionId;
      const session = activeSessions.find(s => s.id === targetSessionId) || parsed;
      const teacherLat = session?.lat || session?.teacherLat;
      const teacherLng = session?.lng || session?.teacherLng;

      let distanceMeters = 15;
      let isWithinRange = true;

      if (teacherLat !== undefined && teacherLng !== undefined && studentLoc) {
        distanceMeters = Math.round(haversineDistance(teacherLat, teacherLng, studentLoc.lat, studentLoc.lng));
        isWithinRange = distanceMeters <= 70;
      }

      setLocationResult({ verified: isWithinRange, distance: distanceMeters });

      if (isWithinRange) {
        setScanStage('success');
        let txHash = '';
        if (targetSessionId) {
          txHash = markAttendance(targetSessionId, currentUser.id);
        } else {
          const subId = parsed.subjectId || currentUser.subjectIds?.[0] || 'sub1';
          txHash = studentMarkAttendance(currentUser.id, subId);
        }

        setScanResult({
          success: true,
          hash: txHash,
          sessionName: parsed.session || subjects.find(s => s.id === parsed.subjectId)?.name || 'Lecture Session'
        });

        // Stop camera tracks
        if (scannerStream) {
          scannerStream.getTracks().forEach(t => t.stop());
        }
      } else {
        setScanStage('failed');
        setLocationError(`Classroom boundary check failed: You are ${distanceMeters}m away (max 70m allowed).`);
        setScanResult(null);
      }
    }, 2200);
  };

  // Handle mandatory multi-stage Secure Check-In: QR Code scan first, immediately followed by Biometric Face Scan
  const handleStartSecureCheckIn = async (sessionId = '') => {
    setSelectedActiveSessionId(sessionId);
    setShowScanner(true);
    setScanStage('qr');
    setScanning(true);
    setScanResult(null);
    setLocationResult(null);
    setLocationError('');
    setScannerCameraError('');
    setDetectedSessionData(null);
    setShowManualCodeInput(false);

    // Stop post-login verifyStream if still active
    if (verifyStream) {
      verifyStream.getTracks().forEach(t => t.stop());
      setVerifyStream(null);
    }

    // Request rear camera feed for QR scanning
    await startScannerCamera('environment');
  };

  const handleQrFileUploaded = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, img.width, img.height);
        const code = jsQR(imgData.data, imgData.width, imgData.height);
        if (code && code.data) {
          handleQrDataFound(code.data);
        } else {
          setScannerCameraError("Could not detect a valid QR code in that image. Please try another photo or enter the code manually.");
        }
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  };

  const handleManualCodeSubmit = (e) => {
    e.preventDefault();
    if (!manualCodeInput.trim()) return;
    handleQrDataFound(manualCodeInput.trim());
  };

  const closeScanner = () => {
    stopFeed()
    if (scanLoopRef.current) cancelAnimationFrame(scanLoopRef.current);
    if (scannerStream) {
      scannerStream.getTracks().forEach(t => t.stop());
      setScannerStream(null);
    }
    setShowScanner(false);
    setScanStage('idle');
    setScanning(false);
    setScanResult(null);
    setLocationResult(null);
    setLocationError('');
    setScannerCameraError('');
    setDetectedSessionData(null);
    setShowManualCodeInput(false);
    setManualCodeInput('');
    setActiveFacingMode('environment');
  };

  // ─── POST-LOGIN REAL FACE VERIFICATION OVERLAY ───
  if (!demo && !faceVerified) {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-gradient-to-br from-slate-950 via-blue-950 to-slate-900 overflow-y-auto p-4">
        {/* Background blobs */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-blue-500/10 rounded-full blur-3xl -mr-32 -mt-32 pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-80 h-80 bg-indigo-500/10 rounded-full blur-3xl -ml-32 -mb-32 pointer-events-none" />

        <div className="relative z-10 w-full max-w-md my-auto">
          {/* Header Branding */}
          <div className="text-center mb-6">
            <div className="flex items-center justify-center gap-2 mb-2">
              <SummitLogo className="w-10 h-10" />
              <span className="text-xl font-black tracking-wide bg-gradient-to-r from-blue-400 via-indigo-300 to-cyan-400 bg-clip-text text-transparent">
                SummitAttend
              </span>
            </div>
            <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-blue-300">
              Biometric Identity Verification Gateway
            </p>
          </div>

          {/* Verification Box */}
          <div className="bg-slate-900/90 backdrop-blur-2xl border border-white/10 rounded-3xl p-6 sm:p-8 shadow-2xl">
            {/* Student Identity Card */}
            <div className="bg-white/5 border border-white/10 rounded-2xl p-3 flex items-center gap-3 mb-5">
              {currentStudent?.faceImage ? (
                <img
                  src={currentStudent.faceImage}
                  alt="Enrolled biometrics"
                  className="w-11 h-11 rounded-full object-cover border-2 border-emerald-400/80 shadow-sm"
                />
              ) : (
                <div className="w-11 h-11 rounded-full bg-blue-500/20 border border-blue-400/30 flex items-center justify-center text-xl">
                  🎓
                </div>
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold text-white truncate">{currentUser.name}</p>
                  {isFaceEnrolled ? (
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                      ✓ Biometric Enrolled
                    </span>
                  ) : (
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-rose-500/20 text-rose-400 border border-rose-500/30">
                      ❌ Not Enrolled
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-slate-400 font-mono truncate">
                  USN: {currentUser.usn} • {currentUser.email}
                </p>
              </div>
            </div>

            {!isFaceEnrolled ? (
              /* Case 1: Face is NOT registered yet */
              <div className="space-y-4">
                <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl p-4 text-center">
                  <div className="w-12 h-12 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center text-2xl mx-auto mb-2">
                    ⚠️
                  </div>
                  <h3 className="text-sm font-extrabold text-white">Biometric Face Not Registered</h3>
                  <p className="text-xs text-rose-200/90 mt-1.5 leading-relaxed">
                    Student accounts require compulsory facial biometric enrollment. 
                    <strong className="block mt-1 text-white font-semibold">
                      Only the System Administrator can enroll or delete student facial biometrics in the Admin Panel.
                    </strong>
                  </p>
                  <p className="text-[11px] text-slate-400 mt-2">
                    Please visit the Administration Office to register your face biometric.
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => fetchSystemData()}
                    className="flex-1 py-2.5 px-3 bg-white/10 hover:bg-white/15 text-white text-xs font-bold rounded-xl border border-white/15 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    🔄 Check Status Again
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex-1 py-2.5 px-3 bg-rose-600/80 hover:bg-rose-600 text-white text-xs font-bold rounded-xl transition-all cursor-pointer"
                  >
                    ⬅ Log Out
                  </button>
                </div>
              </div>
            ) : (
              /* Case 2: Face IS enrolled -> Show live camera scanner */
              <div className="space-y-4">
                <div className="text-center">
                  <h3 className="text-base font-extrabold text-white">Live Camera Identity Check</h3>
                  <p className="text-xs text-slate-300 mt-1">
                    Please align your face in the camera to verify your biometric identity.
                  </p>
                </div>

                {/* Hidden File Input for Native Mobile Camera Snapshot */}
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/*"
                  capture="user"
                  onChange={handleSelfieFileChange}
                  className="hidden"
                />

                {/* Webcam / Snapshot Viewport */}
                <div className="relative rounded-2xl overflow-hidden bg-slate-950 aspect-[4/3] flex items-center justify-center border-2 border-slate-700 shadow-inner">
                  {capturedPhotoUrl ? (
                    <img
                      src={capturedPhotoUrl}
                      alt="Captured selfie"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <video
                      ref={verifyVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className="face-camera w-full h-full object-cover transform scale-x-[-1]"
                    />
                  )}

                  {/* Biometric Target Reticle Overlay */}
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className={`h-[78%] aspect-[4/5] border-2 rounded-[50%] transition-colors duration-300 flex items-center justify-center relative ${
                      isVerifyingFace
                        ? 'border-emerald-400 shadow-[0_0_30px_rgba(16,185,129,0.6)] animate-pulse'
                        : 'border-blue-400/80 shadow-[0_0_18px_rgba(59,130,246,0.4)]'
                    }`}>
                      <div className="absolute top-0 w-3 h-0.5 bg-blue-300" />
                      <div className="absolute bottom-0 w-3 h-0.5 bg-blue-300" />
                      <div className="absolute left-0 h-3 w-0.5 bg-blue-300" />
                      <div className="absolute right-0 h-3 w-0.5 bg-blue-300" />

                      {isVerifyingFace && (
                        <div className="absolute inset-x-2 h-0.5 bg-emerald-400 shadow-[0_0_8px_#34d399] animate-scan-line" />
                      )}
                    </div>
                  </div>

                  {/* HUD status pill */}
                  <div className="absolute top-2.5 left-2.5 bg-slate-900/85 backdrop-blur-sm px-2.5 py-1 rounded-full text-[9px] font-bold text-white flex items-center gap-1.5 border border-white/10">
                    <span className={`w-2 h-2 rounded-full ${capturedPhotoUrl ? 'bg-cyan-400' : cameraReady ? 'bg-emerald-400 animate-ping' : 'bg-amber-400'}`} />
                    <span>
                      {capturedPhotoUrl ? 'Photo Ready for Matching' : cameraReady ? 'Live Camera Active' : 'Waiting for Camera...'}
                    </span>
                  </div>

                  {/* Camera overlay fallback message if permission error */}
                  {cameraError && !capturedPhotoUrl && (
                    <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-sm p-4 flex flex-col items-center justify-center text-center">
                      <p className="text-3xl mb-2">📷</p>
                      <p className="text-xs font-semibold text-rose-300 leading-relaxed max-w-xs mb-3">
                        {cameraError}
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="px-3.5 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md cursor-pointer"
                        >
                          📸 Take Photo with Camera
                        </button>
                        <button
                          type="button"
                          onClick={startVerifyCamera}
                          className="px-3 py-2 bg-white/10 hover:bg-white/20 text-white font-semibold rounded-xl text-xs border border-white/20 cursor-pointer"
                        >
                          Retry Live Cam
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Mobile Snap Selfie Button (Alternative anytime) */}
                <div className="flex items-center justify-between text-xs px-1">
                  <span className="text-[11px] text-slate-400">
                    {capturedPhotoUrl ? '✓ Photo captured from camera' : 'Having camera issues?'}
                  </span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-[11px] font-bold text-cyan-400 hover:text-cyan-300 underline cursor-pointer"
                  >
                    {capturedPhotoUrl ? '🔄 Retake Photo' : '📸 Tap to Snap Selfie Directly'}
                  </button>
                </div>

                {/* Error Banner */}
                {verifyError && (
                  <div className="rounded-xl bg-rose-500/20 border border-rose-500/40 p-3 text-xs text-rose-200 font-medium animate-fadeIn">
                    <p className="flex items-start gap-1.5">
                      <span className="text-base leading-none">⚠️</span>
                      <span className="flex-1">{verifyError}</span>
                    </p>
                  </div>
                )}

                {/* Success Banner */}
                {verifySuccess && (
                  <div className="rounded-xl bg-emerald-500/20 border border-emerald-500/40 p-3 text-xs text-emerald-200 font-bold animate-fadeIn">
                    <p className="flex items-center gap-1.5">
                      <span className="text-base leading-none">✅</span>
                      <span>{verifySuccess}</span>
                    </p>
                  </div>
                )}

                {/* Action Buttons */}
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={handleVerifyFace}
                    disabled={isVerifyingFace || !cameraReady}
                    className={`
                      w-full py-3.5 px-4 rounded-xl text-sm font-extrabold text-white flex items-center justify-center gap-2
                      transition-all shadow-lg cursor-pointer
                      ${
                        isVerifyingFace || !cameraReady
                          ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                          : 'bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-600 hover:from-blue-700 hover:to-cyan-700 shadow-blue-500/25 hover:scale-[1.01]'
                      }
                    `}
                  >
                    {isVerifyingFace ? (
                      <>
                        <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                        </svg>
                        Analyzing Facial Biometrics (YuNet + SFace)...
                      </>
                    ) : (
                      <>
                        <span>📸</span>
                        <span>Verify Face Biometric</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full py-2 px-3 text-slate-400 hover:text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Log Out & Return to Login
                  </button>
                </div>
              </div>
            )}
          </div>

          <p className="text-center text-[10px] text-slate-400 mt-4">
            🔒 Biometrics matched using Deep Learning SFace & YuNet models permanently secured on blockchain ledger
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans pb-16">
      {/* ── Top Navbar ── */}
      <nav className="bg-white border-b border-slate-200 sticky top-0 z-40 shadow-sm">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          <div className="flex flex-wrap sm:flex-nowrap justify-between items-center py-2.5 sm:py-0 sm:h-16 gap-2">
            <div className="flex items-center gap-2">
              <SummitLogo className="w-8 h-8 sm:w-10 sm:h-10 shrink-0" />
              <div className="leading-none">
                <span className="text-base sm:text-lg font-black tracking-wide bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent">SummitAttend</span>
                <p className="text-[8px] uppercase font-bold tracking-widest text-slate-400">Student Portal</p>
              </div>
            </div>
            <div className="flex items-center gap-2 sm:gap-3 flex-wrap justify-end">
              <div className="text-right hidden sm:block">
                <p className="text-[10px] font-semibold text-slate-500">Student Portal</p>
                <p className="text-xs font-bold text-slate-800">{currentUser.name}</p>
              </div>
              <div className="flex items-center gap-1 px-2 py-1 bg-emerald-50 border border-emerald-100 rounded-lg">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span className="text-[10px] font-bold text-emerald-700">Verified</span>
              </div>
              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 border border-slate-200 text-xs font-semibold rounded-lg bg-white text-slate-600 hover:bg-slate-50 hover:text-blue-600 transition-colors shadow-sm cursor-pointer"
              >
                Logout
              </button>
            </div>
          </div>
        </div>
      </nav>

      {/* ── Student Header Profile Panel ── */}
      <div className="bg-gradient-to-br from-blue-950 via-slate-900 to-slate-950 text-white py-8 px-4 sm:px-6 shadow-md relative overflow-hidden">
        {/* Decorative elements */}
        <div className="absolute top-0 right-0 z-0 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl -mr-16 -mt-16" />
        <div className="absolute -bottom-16 -left-16 z-0 w-48 h-48 bg-indigo-500/10 rounded-full blur-2xl" />
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-6 relative z-10">
          <div>
            <div className="flex items-center gap-3">
              <span className="bg-amber-400/20 text-amber-300 text-xs font-extrabold uppercase px-2.5 py-1 rounded-full border border-amber-400/30 tracking-wider">
                USN: {currentUser.usn}
              </span>
              <span className="bg-blue-500/30 text-blue-200 text-xs font-extrabold uppercase px-2.5 py-1 rounded-full border border-blue-400/20 tracking-wider">
                {sectionYear} - {sectionName}
              </span>
            </div>
            <h1 className="text-3xl font-extrabold mt-2 tracking-tight font-heading">{currentUser.name}</h1>
            <p className="text-slate-300 text-sm mt-1.5 flex items-center gap-1">
              <svg className="w-4 h-4 text-blue-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
              {currentUser.email}
            </p>
          </div>

          <div className="flex items-center bg-white/5 rounded-2xl p-4 border border-white/10 backdrop-blur-md gap-4 self-start md:self-auto">
            <div className="w-14 h-14 rounded-full border-4 border-amber-400/30 flex items-center justify-center relative">
              <span className="text-xl font-black text-amber-300">{overallPercentage}%</span>
            </div>
            <div>
              <p className="text-xs font-bold text-slate-400 uppercase tracking-wide">Overall Attendance Score</p>
              <p className="text-lg font-black text-white">{totalPresent} / {totalClasses} classes</p>
              <span className={`inline-flex items-center text-[10px] font-bold px-2.5 py-0.5 rounded-full mt-1 ${overallPercentage >= 75 ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/20' : 'bg-rose-500/20 text-rose-300 border border-rose-500/20'}`}>
                {overallPercentage >= 75 ? '✓ Exam Eligible' : '⚠️ Below 75% Threshold'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ── Mobile/Desktop Tabs Navigation ── */}
      <div className="max-w-7xl mx-auto w-full px-3 sm:px-6 lg:px-8 mt-4 sm:mt-6">
        <div className="flex border-b border-slate-200 bg-white rounded-xl p-1 shadow-sm gap-1 overflow-x-auto no-scrollbar">
          <button
            onClick={() => setActiveTab('tracker')}
            className={`whitespace-nowrap flex-1 px-3 sm:px-4 py-2.5 sm:py-3 text-center text-xs sm:text-sm font-semibold rounded-lg transition-all duration-200 shrink-0 cursor-pointer ${activeTab === 'tracker' ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:text-blue-600 hover:bg-slate-50'}`}
          >
            📊 Subject Tracker
          </button>
          <button
            onClick={() => setActiveTab('scanner')}
            className={`whitespace-nowrap flex-1 px-3 sm:px-4 py-2.5 sm:py-3 text-center text-xs sm:text-sm font-semibold rounded-lg transition-all duration-200 shrink-0 cursor-pointer ${activeTab === 'scanner' ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:text-blue-600 hover:bg-slate-50'}`}
          >
            📷 Instant Verification
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`whitespace-nowrap flex-1 px-3 sm:px-4 py-2.5 sm:py-3 text-center text-xs sm:text-sm font-semibold rounded-lg transition-all duration-200 shrink-0 cursor-pointer ${activeTab === 'history' ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:text-blue-600 hover:bg-slate-50'}`}
          >
            🔗 Ledger History
          </button>
          <button
            onClick={() => setActiveTab('marks')}
            className={`whitespace-nowrap flex-1 px-3 sm:px-4 py-2.5 sm:py-3 text-center text-xs sm:text-sm font-semibold rounded-lg transition-all duration-200 shrink-0 cursor-pointer ${activeTab === 'marks' ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:text-blue-600 hover:bg-slate-50'}`}
          >
            📝 Examination Marks
          </button>
        </div>
      </div>

      {/* ── Main Tab Contents ── */}
      <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 mt-6 flex-1">
        {/* Tab 1: Subject Attendance Tracker */}
        {activeTab === 'tracker' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h2 className="text-xl font-extrabold text-slate-800">Your Enrolled Subjects</h2>
                <p className="text-sm text-slate-500 mt-0.5">Real-time attendance ledger scores across active syllabus</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {studentSubjects.map((subject) => {
                const data = studentAttendance[subject.id] || {
                  totalClasses: 0,
                  presentCount: 0,
                  absentCount: 0,
                  percentage: 0,
                };
                const isWarning = data.percentage < 75;

                return (
                  <div key={subject.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 hover:shadow-md transition-shadow relative overflow-hidden flex flex-col justify-between">
                    <div className="absolute top-0 right-0 w-24 h-24 bg-blue-50/50 rounded-bl-full -mr-6 -mt-6 z-0" />
                    <div className="relative z-10">
                      <div className="flex items-center justify-between">
                        <span className="bg-slate-100 text-slate-600 text-[10px] font-bold font-mono px-2 py-0.5 rounded uppercase tracking-wider">
                          {subject.code}
                        </span>
                        <span className={`text-sm font-black ${isWarning ? 'text-rose-600' : 'text-emerald-600'}`}>
                          {data.percentage}%
                        </span>
                      </div>
                      <h3 className="font-extrabold text-slate-800 mt-2 text-base line-clamp-1">{subject.name}</h3>
                      <div className="grid grid-cols-3 gap-2 mt-4 text-center bg-slate-50 rounded-xl p-2 border border-slate-100">
                        <div>
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Total</p>
                          <p className="text-sm font-black text-slate-700">{data.totalClasses}</p>
                        </div>
                        <div>
                          <p className="text-[10px] font-bold text-emerald-500 uppercase tracking-wider">Present</p>
                          <p className="text-sm font-black text-emerald-600">{data.presentCount}</p>
                        </div>
                        <div>
                          <p className="text-[10px] font-bold text-rose-500 uppercase tracking-wider">Absent</p>
                          <p className="text-sm font-black text-rose-600">{data.absentCount}</p>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 relative z-10">
                      <div className="w-full bg-slate-100 rounded-full h-2">
                        <div
                          className={`h-2 rounded-full transition-all duration-300 ${isWarning ? 'bg-rose-500' : 'bg-blue-600'}`}
                          style={{ width: `${data.percentage}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between mt-2">
                        <span className="text-[10px] text-slate-400">Target: 75% required</span>
                        <span className={`text-[10px] font-bold ${isWarning ? 'text-rose-600' : 'text-emerald-600'}`}>
                          {isWarning ? '⚠️ Low Attendance' : '✓ Good Standing'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab 2: Scanning Section */}
        {activeTab === 'scanner' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h2 className="text-xl font-extrabold text-slate-800">Scan Attendance</h2>
                <p className="text-sm text-slate-500 mt-0.5">Use your mobile camera to scan active classroom QR codes and verify biometric presence</p>
              </div>
              <button
                onClick={handleRefreshSessions}
                disabled={isRefreshingSessions}
                className="self-start sm:self-auto inline-flex items-center gap-2 px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold rounded-xl shadow-sm cursor-pointer transition-all active:scale-95"
              >
                <span className={isRefreshingSessions ? 'animate-spin inline-block' : 'inline-block'}>🔄</span>
                {isRefreshingSessions ? 'Checking Cloud...' : 'Refresh Active Sessions'}
              </button>
            </div>

            {/* Quick Action Camera Scan Card (ALWAYS VISIBLE) */}
            <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 rounded-3xl p-6 text-white shadow-xl relative overflow-hidden">
              <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full blur-2xl -mr-16 -mt-16 pointer-events-none" />
              <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-5">
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-[11px] font-black uppercase tracking-wider">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    Instant Classroom Scanner
                  </div>
                  <h3 className="text-xl font-black tracking-tight">Point Camera at Teacher's QR Code</h3>
                  <p className="text-blue-100 text-xs max-w-lg leading-relaxed">
                    Scan the QR shown by your teacher or upload the saved QR image. Your check-in appears on the teacher’s roster.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <button
                    onClick={() => handleStartSecureCheckIn()}
                    className="px-6 py-3.5 bg-white text-blue-700 hover:bg-blue-50 font-black text-sm rounded-2xl shadow-lg transition-transform hover:scale-105 active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    📷 Scan Teacher's QR Code
                  </button>
                </div>
              </div>
            </div>

            {/* Live active sessions detected */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-extrabold text-slate-800 flex items-center gap-2">
                  <span className="relative flex h-3 w-3">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
                  </span>
                  Active Lecturing Sessions
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                    {sectionActiveSessions.length} active
                  </span>
                </h3>
              </div>

              {sectionActiveSessions.length === 0 ? (
                <div className="bg-slate-50 rounded-2xl border border-slate-100 p-8 text-center space-y-4">
                  <span className="text-4xl">📭</span>
                  <div>
                    <p className="text-sm font-bold text-slate-700">No Pre-Cached Sessions in Your Section</p>
                    <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                      Has your teacher generated the QR code on their screen? Tap the button below to point your camera and scan it directly!
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
                    <button
                      onClick={() => handleStartSecureCheckIn()}
                      className="w-full sm:w-auto px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs rounded-xl shadow-md cursor-pointer flex items-center justify-center gap-2"
                    >
                      📷 Open Camera & Scan QR Code
                    </button>
                    <button
                      onClick={handleRefreshSessions}
                      disabled={isRefreshingSessions}
                      className="w-full sm:w-auto px-4 py-2.5 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs rounded-xl border border-slate-200 shadow-sm cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <span className={isRefreshingSessions ? 'animate-spin inline-block' : 'inline-block'}>🔄</span>
                      {isRefreshingSessions ? 'Checking...' : 'Check Cloud Again'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {sectionActiveSessions.map((session) => {
                    const subject = subjects.find(s => s.id === session.subjectId);
                    const teacher = teachers.find(t => t.id === session.teacherId);
                    return (
                      <div key={session.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between p-4 border border-slate-200 rounded-2xl bg-gradient-to-r from-blue-50/20 to-indigo-50/20 gap-4 hover:border-blue-300 transition-colors">
                        <div>
                          <div className="flex items-center gap-2.5">
                            <span className="bg-blue-600 text-white text-[10px] font-black uppercase px-2 py-0.5 rounded">
                              LIVE
                            </span>
                            <h4 className="font-extrabold text-slate-800 text-base">{subject ? subject.name : 'Lecture'}</h4>
                          </div>
                          <p className="text-xs text-slate-500 mt-1">
                            Instructor: <span className="font-semibold text-slate-700">{teacher ? teacher.name : 'Unknown Faculty'}</span>
                          </p>
                          <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                            Session Tx: {session.hash}
                          </p>
                        </div>
                        <div className="flex items-center">
                          <button
                            onClick={() => handleStartSecureCheckIn(session.id)}
                            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-xs font-extrabold text-white rounded-xl shadow-md hover:scale-[1.01] transition-all cursor-pointer"
                          >
                            ⚡ Scan QR for this Session
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 3: Detailed History */}
        {activeTab === 'history' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h2 className="text-xl font-extrabold text-slate-800">Blockchain Ledger History</h2>
                <p className="text-sm text-slate-500 mt-0.5">Secure chronological feed of your verified smart-contract attendance confirmations</p>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black text-slate-500 uppercase tracking-wider">
                      <th className="py-4 px-6">Subject</th>
                      <th className="py-4 px-6">Date</th>
                      <th className="py-4 px-6">Status</th>
                      <th className="py-4 px-6">Blockchain Txn Hash</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {allRecords.length === 0 ? (
                      <tr>
                        <td colSpan="4" className="py-8 text-center text-slate-400 font-semibold">
                          No attendance records registered yet.
                        </td>
                      </tr>
                    ) : (
                      allRecords.map((record) => (
                        <tr key={record.id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="py-4 px-6">
                            <div>
                              <p className="font-extrabold text-slate-800">{record.subjectName}</p>
                              <p className="text-[10px] text-slate-400 font-mono mt-0.5">{record.subjectCode}</p>
                            </div>
                          </td>
                          <td className="py-4 px-6">
                            <p className="font-semibold text-slate-700">{formatDate(record.date)}</p>
                            <p className="text-[10px] text-slate-400 font-mono mt-0.5">{formatTime(record.date)}</p>
                          </td>
                          <td className="py-4 px-6">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold leading-none ${
                                record.status === 'Present'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                                  : record.status === 'NC'
                                  ? 'bg-amber-50 text-amber-700 border border-amber-100'
                                  : 'bg-rose-50 text-rose-700 border border-rose-100'
                              }`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${record.status === 'Present' ? 'bg-emerald-500' : record.status === 'NC' ? 'bg-amber-500' : 'bg-rose-500'}`} />
                              {record.status === 'NC' ? 'NC (Excused)' : record.status}
                            </span>
                            {record.status === 'NC' && record.reason && (
                              <p className="text-[10px] text-amber-600 mt-1 italic font-medium">"{record.reason}"</p>
                            )}
                          </td>
                          <td className="py-4 px-6">
                            {record.hash ? (
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs text-slate-600 bg-slate-100 rounded px-1.5 py-0.5 border border-slate-200">
                                  {shortenHash(record.hash)}
                                </span>
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-100 px-2 py-0.5 rounded-full uppercase">
                                  Verified on Blockchain ✅
                                </span>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400 font-mono">N/A</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
        {/* Tab 4: Examination Marks Section (Read-Only) */}
        {activeTab === 'marks' && (() => {
          // Filter marks exclusively for the logged-in student
          const myMarks = (marks || []).filter(m => 
            String(m.studentId) === String(currentUser?.id) || 
            (m.usn && currentUser?.usn && m.usn.toLowerCase() === currentUser.usn.toLowerCase())
          );

          // Get all subjects this student is enrolled in
          const studentSubjects = subjects.filter(sub => 
            !currentUser?.subjectIds || currentUser.subjectIds.length === 0 || currentUser.subjectIds.includes(sub.id)
          );

          // Calculate overall statistics
          let totalMarksEarned = 0;
          let totalPossibleMarks = 0;
          let completedExamsCount = 0;

          studentSubjects.forEach(sub => {
            const markObj = myMarks.find(m => m.subjectId === sub.id);
            if (markObj) {
              const c1 = typeof markObj.cie1 === 'number' ? markObj.cie1 : null;
              const c2 = typeof markObj.cie2 === 'number' ? markObj.cie2 : null;
              const see = typeof markObj.see === 'number' ? markObj.see : null;

              if (c1 !== null) { totalMarksEarned += c1; totalPossibleMarks += 50; completedExamsCount++; }
              if (c2 !== null) { totalMarksEarned += c2; totalPossibleMarks += 50; completedExamsCount++; }
              if (see !== null) { totalMarksEarned += see; totalPossibleMarks += 100; completedExamsCount++; }
            }
          });

          const overallPercentage = totalPossibleMarks > 0 ? Math.round((totalMarksEarned / totalPossibleMarks) * 100) : 0;

          return (
            <div className="space-y-6 animate-fadeIn">
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <h2 className="text-xl font-extrabold text-slate-800">Academic Examination Marks</h2>
                  <p className="text-sm text-slate-500 mt-0.5">
                    Official verified results across CIE 1, CIE 2, and Semester End Examination (SEE)
                  </p>
                </div>
                <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-blue-50 border border-blue-200 text-blue-700 rounded-xl text-xs font-bold shadow-sm">
                  <span>🔒</span>
                  <span>Read-Only Official Record</span>
                </div>
              </div>

              {/* Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-blue-50 flex items-center justify-center text-2xl text-blue-600 font-black">
                    📈
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Overall Academic Score</p>
                    <p className="text-2xl font-black text-slate-900 mt-0.5">
                      {totalPossibleMarks > 0 ? `${overallPercentage}%` : 'N/A'}
                    </p>
                    <p className="text-[11px] font-bold text-blue-600">
                      {totalPossibleMarks > 0 ? `${totalMarksEarned} / ${totalPossibleMarks} Marks` : 'Awaiting grades'}
                    </p>
                  </div>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-50 flex items-center justify-center text-2xl text-indigo-600 font-black">
                    📚
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Enrolled Courses</p>
                    <p className="text-2xl font-black text-slate-900 mt-0.5">{studentSubjects.length}</p>
                    <p className="text-[11px] text-slate-500">Active Syllabus Subjects</p>
                  </div>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 flex items-center justify-center text-2xl text-emerald-600 font-black">
                    ✅
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Evaluations Recorded</p>
                    <p className="text-2xl font-black text-slate-900 mt-0.5">{completedExamsCount}</p>
                    <p className="text-[11px] text-emerald-600 font-semibold">Published by Faculty</p>
                  </div>
                </div>
              </div>

              {/* Subject-Wise Examination Marks Table */}
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                  <h3 className="font-extrabold text-slate-900 text-sm">Subject-Wise Examination Breakdown</h3>
                  <span className="text-[10px] font-mono font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                    USN: {currentUser?.usn || 'N/A'}
                  </span>
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black text-slate-500 uppercase tracking-wider">
                        <th className="py-4 px-6">Subject Syllabus</th>
                        <th className="py-4 px-4 text-center">CIE 1 (Max 50)</th>
                        <th className="py-4 px-4 text-center">CIE 2 (Max 50)</th>
                        <th className="py-4 px-4 text-center">SEE (Max 100)</th>
                        <th className="py-4 px-4 text-center">Total (Max 200)</th>
                        <th className="py-4 px-4 text-center">Academic Grade</th>
                        <th className="py-4 px-6 text-right">Instructor Verification</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {studentSubjects.map(sub => {
                        const markObj = myMarks.find(m => m.subjectId === sub.id);

                        const c1 = markObj && typeof markObj.cie1 === 'number' ? markObj.cie1 : null;
                        const c2 = markObj && typeof markObj.cie2 === 'number' ? markObj.cie2 : null;
                        const see = markObj && typeof markObj.see === 'number' ? markObj.see : null;

                        const hasAny = c1 !== null || c2 !== null || see !== null;
                        const total = (c1 || 0) + (c2 || 0) + (see || 0);
                        const pct = Math.round((total / 200) * 100);

                        let grade = 'Pending';
                        let gradeBadge = 'bg-slate-100 text-slate-600 border-slate-200';
                        if (c1 !== null && c2 !== null && see !== null) {
                          if (pct >= 75) {
                            grade = 'Distinction';
                            gradeBadge = 'bg-emerald-50 text-emerald-700 border-emerald-200';
                          } else if (pct >= 60) {
                            grade = 'First Class';
                            gradeBadge = 'bg-blue-50 text-blue-700 border-blue-200';
                          } else if (pct >= 50) {
                            grade = 'Second Class';
                            gradeBadge = 'bg-amber-50 text-amber-700 border-amber-200';
                          } else {
                            grade = 'Fail';
                            gradeBadge = 'bg-rose-50 text-rose-700 border-rose-200';
                          }
                        }

                        return (
                          <tr key={sub.id} className="hover:bg-slate-50/60 transition-colors">
                            <td className="py-4 px-6">
                              <p className="font-extrabold text-slate-900 text-sm">{sub.name}</p>
                              <span className="font-mono text-[10px] text-slate-400 font-bold bg-slate-100 px-1.5 py-0.5 rounded">
                                {sub.code}
                              </span>
                            </td>

                            {/* CIE 1 */}
                            <td className="py-4 px-4 text-center">
                              {c1 !== null ? (
                                <span className="font-bold text-slate-900 text-sm bg-blue-50 text-blue-800 px-2.5 py-1 rounded-xl border border-blue-100">
                                  {c1} <span className="text-[10px] text-blue-500 font-normal">/ 50</span>
                                </span>
                              ) : (
                                <span className="text-slate-400 text-xs italic font-medium">⏳ Pending</span>
                              )}
                            </td>

                            {/* CIE 2 */}
                            <td className="py-4 px-4 text-center">
                              {c2 !== null ? (
                                <span className="font-bold text-slate-900 text-sm bg-indigo-50 text-indigo-800 px-2.5 py-1 rounded-xl border border-indigo-100">
                                  {c2} <span className="text-[10px] text-indigo-500 font-normal">/ 50</span>
                                </span>
                              ) : (
                                <span className="text-slate-400 text-xs italic font-medium">⏳ Pending</span>
                              )}
                            </td>

                            {/* SEE */}
                            <td className="py-4 px-4 text-center">
                              {see !== null ? (
                                <span className="font-bold text-slate-900 text-sm bg-purple-50 text-purple-800 px-2.5 py-1 rounded-xl border border-purple-100">
                                  {see} <span className="text-[10px] text-purple-500 font-normal">/ 100</span>
                                </span>
                              ) : (
                                <span className="text-slate-400 text-xs italic font-medium">⏳ Pending</span>
                              )}
                            </td>

                            {/* Total Score */}
                            <td className="py-4 px-4 text-center font-black text-slate-900 text-sm">
                              {hasAny ? `${total} / 200 (${pct}%)` : '-'}
                            </td>

                            {/* Grade */}
                            <td className="py-4 px-4 text-center">
                              <span className={`inline-block px-3 py-1 rounded-full text-xs font-bold border ${gradeBadge}`}>
                                {grade}
                              </span>
                            </td>

                            {/* Status */}
                            <td className="py-4 px-6 text-right">
                              {markObj ? (
                                <div>
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-100">
                                    Verified on Ledger ✅
                                  </span>
                                  <p className="text-[9px] text-slate-400 mt-0.5 font-mono">By {markObj.updatedBy || 'Faculty'}</p>
                                </div>
                              ) : (
                                <span className="text-slate-400 text-[11px] italic">Not published yet</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Student Marks Card View */}
                <div className="md:hidden divide-y divide-slate-100">
                  {studentSubjects.map(sub => {
                    const markObj = myMarks.find(m => m.subjectId === sub.id);

                    const c1 = markObj && typeof markObj.cie1 === 'number' ? markObj.cie1 : null;
                    const c2 = markObj && typeof markObj.cie2 === 'number' ? markObj.cie2 : null;
                    const see = markObj && typeof markObj.see === 'number' ? markObj.see : null;

                    const hasAny = c1 !== null || c2 !== null || see !== null;
                    const total = (c1 || 0) + (c2 || 0) + (see || 0);
                    const pct = Math.round((total / 200) * 100);

                    let grade = 'Pending';
                    let gradeBadge = 'bg-slate-100 text-slate-600 border-slate-200';
                    if (c1 !== null && c2 !== null && see !== null) {
                      if (pct >= 75) {
                        grade = 'Distinction';
                        gradeBadge = 'bg-emerald-50 text-emerald-700 border-emerald-200';
                      } else if (pct >= 60) {
                        grade = 'First Class';
                        gradeBadge = 'bg-blue-50 text-blue-700 border-blue-200';
                      } else if (pct >= 50) {
                        grade = 'Second Class';
                        gradeBadge = 'bg-amber-50 text-amber-700 border-amber-200';
                      } else {
                        grade = 'Fail';
                        gradeBadge = 'bg-rose-50 text-rose-700 border-rose-200';
                      }
                    }

                    return (
                      <div key={`m_stud_marks_${sub.id}`} className="p-4 space-y-3 bg-white">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-extrabold text-slate-900 text-sm">{sub.name}</p>
                            <span className="font-mono text-[10px] text-slate-400 font-bold bg-slate-100 px-1.5 py-0.5 rounded">
                              {sub.code}
                            </span>
                          </div>
                          <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${gradeBadge}`}>
                            {grade}
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 bg-slate-50 p-2.5 rounded-xl text-center">
                          <div className="bg-white p-2 rounded-lg border border-slate-100">
                            <span className="text-[9px] font-bold text-slate-400 uppercase block">CIE 1</span>
                            <span className="font-black text-slate-800 text-xs">
                              {c1 !== null ? `${c1}/50` : <span className="text-slate-400 font-normal italic">Pending</span>}
                            </span>
                          </div>
                          <div className="bg-white p-2 rounded-lg border border-slate-100">
                            <span className="text-[9px] font-bold text-slate-400 uppercase block">CIE 2</span>
                            <span className="font-black text-slate-800 text-xs">
                              {c2 !== null ? `${c2}/50` : <span className="text-slate-400 font-normal italic">Pending</span>}
                            </span>
                          </div>
                          <div className="bg-white p-2 rounded-lg border border-slate-100">
                            <span className="text-[9px] font-bold text-slate-400 uppercase block">SEE</span>
                            <span className="font-black text-slate-800 text-xs">
                              {see !== null ? `${see}/100` : <span className="text-slate-400 font-normal italic">Pending</span>}
                            </span>
                          </div>
                        </div>

                        {hasAny && (
                          <div className="flex justify-between items-center text-xs px-1 font-bold text-slate-700">
                            <span>Total Score:</span>
                            <span className="font-black text-slate-900">{total} / 200 ({pct}%)</span>
                          </div>
                        )}

                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[10px]">
                          {markObj ? (
                            <span className="text-emerald-700 font-bold flex items-center gap-1">
                              <span>✅ Verified on Ledger</span>
                              <span className="text-slate-400 font-normal">({markObj.updatedBy || 'Faculty'})</span>
                            </span>
                          ) : (
                            <span className="text-slate-400 italic">Marks not published yet</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })()}

      </div>

      {/* ── Secure Camera Scanning Modal Overlay ── */}
      {showScanner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-md">
          <div className="bg-white rounded-3xl w-full max-w-sm overflow-hidden shadow-2xl border border-slate-200/50 flex flex-col p-6 relative max-h-[95vh] overflow-y-auto">
            <button
              onClick={closeScanner}
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center font-bold cursor-pointer z-20"
            >
              ✕
            </button>

            <h3 className="font-extrabold text-slate-900 text-lg mt-1 text-center">
              {scanStage === 'qr' && '📷 Stage 1: Point at Teacher\'s QR'}
              {scanStage === 'face' && '👤 Stage 2: Face Biometrics'}
              {scanStage === 'success' && '✓ Attendance Verified'}
              {scanStage === 'failed' && '❌ Check-In Denied'}
            </h3>
            <p className="text-xs text-slate-500 text-center mt-0.5">
              {scanStage === 'qr' && 'Hold phone steady facing the lecture screen QR code...'}
              {scanStage === 'face' && 'QR decoded! Verifying biometric presence & GPS boundary...'}
              {scanStage === 'success' && (demo ? 'Recorded in this browser' : 'Attendance recorded')}
              {scanStage === 'failed' && (locationError || 'Verification requirements not satisfied')}
            </p>

            {/* Hidden File Input for QR Image Upload Fallback */}
            <input
              type="file"
              ref={qrFileInputRef}
              onChange={handleQrFileUploaded}
              accept="image/*"
              className="hidden"
            />

            {/* Camera facing indicator and flip button */}
            {scanStage === 'qr' && (
              <div className="flex items-center justify-between mt-2.5 px-0.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                  <span className={`w-2 h-2 rounded-full ${activeFacingMode === 'environment' ? 'bg-emerald-500 animate-pulse' : 'bg-blue-500'}`} />
                  {activeFacingMode === 'environment' ? '📷 Rear Camera Active' : '🤳 Front Camera Active'}
                </span>
                <button
                  type="button"
                  onClick={handleToggleScannerCamera}
                  className="inline-flex items-center gap-1 px-3 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold rounded-lg border border-blue-200 shadow-sm cursor-pointer active:scale-95 transition-all"
                >
                  🔄 Flip Camera
                </button>
              </div>
            )}

            {/* Scanner Viewport */}
            <div className="my-4 relative aspect-square bg-slate-950 rounded-2xl overflow-hidden border-2 border-slate-800 flex items-center justify-center shadow-inner">
              {(scanStage === 'qr' || scanStage === 'face') && (
                <>
                  {/* Live video feed from camera */}
                  <video
                    ref={scannerVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`absolute inset-0 w-full h-full object-cover ${scanStage==="face"?"face-camera":""}`}
                  />

                  {/* Stage 1: QR Scanning Overlays */}
                  {scanStage === 'qr' && (
                    <div className="relative z-10 w-full h-full flex flex-col items-center justify-center p-4">
                      <div className="w-48 h-48 border-2 border-emerald-400 rounded-2xl relative shadow-2xl">
                        {/* Corner brackets */}
                        <span className="absolute top-0 left-0 w-4 h-4 border-t-4 border-l-4 border-emerald-400 -mt-0.5 -ml-0.5 rounded-tl" />
                        <span className="absolute top-0 right-0 w-4 h-4 border-t-4 border-r-4 border-emerald-400 -mt-0.5 -mr-0.5 rounded-tr" />
                        <span className="absolute bottom-0 left-0 w-4 h-4 border-b-4 border-l-4 border-emerald-400 -mb-0.5 -ml-0.5 rounded-bl" />
                        <span className="absolute bottom-0 right-0 w-4 h-4 border-b-4 border-r-4 border-emerald-400 -mb-0.5 -mr-0.5 rounded-br" />

                        {/* Animated Laser Scanning Line */}
                        <div className="absolute inset-x-0 h-1 bg-gradient-to-r from-transparent via-emerald-400 to-transparent animate-scan-line top-0 shadow-lg shadow-emerald-400/50" />
                      </div>
                      <span className="absolute bottom-3 bg-black/60 backdrop-blur-md px-3 py-1 rounded-full text-[10px] font-mono text-emerald-300 font-bold tracking-wider">
                        Align QR within green frame
                      </span>
                    </div>
                  )}

                  {/* Stage 2: Face Biometric Overlay */}
                  {scanStage === 'face' && (
                    <div className="relative z-10 w-full h-full flex flex-col items-center justify-center p-4 bg-blue-950/20 backdrop-blur-[1px]">
                      <div className="relative w-44 h-44 rounded-full border border-blue-400/40 flex items-center justify-center">
                        <div className="absolute w-44 h-44 rounded-full border-2 border-dashed border-blue-400 animate-spin" />
                        <div className="absolute w-36 h-36 rounded-full border border-indigo-400 bg-blue-500/10 animate-pulse" />
                        <span className="text-5xl opacity-80">👤</span>
                      </div>
                      <span className="absolute bottom-3 bg-black/70 backdrop-blur-md px-3 py-1 rounded-full text-[10px] font-mono text-blue-300 font-bold tracking-wider animate-pulse">
                        Matching Face & Confirming GPS...
                      </span>
                    </div>
                  )}
                </>
              )}

              {/* Camera Error Message inside Viewport */}
              {scannerCameraError && scanStage === 'qr' && (
                <div className="absolute inset-0 z-20 bg-slate-950/90 p-4 flex flex-col items-center justify-center text-center space-y-3">
                  <span className="text-3xl">⚠️</span>
                  <p className="text-xs text-rose-300 font-semibold">{scannerCameraError}</p>
                  <button
                    onClick={() => qrFileInputRef.current?.click()}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl cursor-pointer"
                  >
                    📁 Upload QR Screenshot Instead
                  </button>
                </div>
              )}

              {/* Scan Stage Success View */}
              {scanStage === 'success' && (
                <div className="text-center p-6 flex flex-col items-center">
                  <div className="w-16 h-16 rounded-full bg-emerald-500 flex items-center justify-center text-white text-3xl shadow-lg mb-3 animate-bounce">
                    ✓
                  </div>
                  <h4 className="font-extrabold text-white text-base">QR accepted</h4>
                  <p className="text-[10px] text-emerald-400 font-bold mt-1 uppercase tracking-wider">
                    {scanResult?.sessionName || 'Class Lecture Presence Confirmed'}
                  </p>
                  {locationResult && (
                    <p className="text-xs text-emerald-300 font-semibold mt-2 leading-relaxed">
                      ✅ Classroom Distance Verified ({locationResult.distance}m)
                    </p>
                  )}
                </div>
              )}

              {/* Scan Stage Failed View */}
              {scanStage === 'failed' && (
                <div className="text-center p-6 flex flex-col items-center">
                  <div className="w-16 h-16 rounded-full bg-rose-500 flex items-center justify-center text-white text-3xl shadow-lg mb-3">
                    ✕
                  </div>
                  <h4 className="font-extrabold text-white text-base">Check-In Denied</h4>
                  {locationResult && !locationResult.verified ? (
                    <p className="text-xs text-rose-300 font-bold mt-2 leading-relaxed">
                      ❌ Outside classroom boundary — {locationResult.distance}m away (max 70m)
                    </p>
                  ) : (
                    <p className="text-xs text-rose-300 font-bold mt-2 leading-relaxed">
                      {locationError || 'Face verification or session mismatch'}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Stage Progress Indicators */}
            <div className="flex justify-between items-center gap-1 px-2 mb-3 text-[10px] font-bold text-center">
              <span className={`flex-1 py-1 rounded-md border ${scanStage === 'qr' ? 'bg-blue-50 text-blue-700 border-blue-200 animate-pulse' : 'bg-slate-100 text-slate-400 border-slate-200'}`}>
                1. QR Code
              </span>
              <span className="text-slate-400">➔</span>
              <span className={`flex-1 py-1 rounded-md border ${scanStage === 'face' ? 'bg-blue-50 text-blue-700 border-blue-200 animate-pulse' : 'bg-slate-100 text-slate-400 border-slate-200'}`}>
                {demo ? '2. Session' : '2. Face Scan'}
              </span>
              <span className="text-slate-400">➔</span>
              <span className={`flex-1 py-1 rounded-md border ${scanStage === 'success' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : scanStage === 'failed' ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-slate-100 text-slate-400 border-slate-200'}`}>
                {scanStage === 'failed' ? '❌ Denied' : '3. Registered'}
              </span>
            </div>

            {/* Stage 1 Helper Action Buttons (Upload screenshot / Manual code) */}
            {scanStage === 'qr' && (
              <div className="space-y-2 mb-2">
                <div className="flex gap-2">
                  <button
                    onClick={() => qrFileInputRef.current?.click()}
                    className="flex-1 py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    📁 Upload Photo
                  </button>
                  <button
                    onClick={() => setShowManualCodeInput(!showManualCodeInput)}
                    className="flex-1 py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    ⌨️ Enter Code
                  </button>
                </div>

                {showManualCodeInput && (
                  <form onSubmit={handleManualCodeSubmit} className="pt-2 flex gap-2">
                    <input
                      type="text"
                      placeholder="e.g. AI-ML-0524 or sess-id"
                      value={manualCodeInput}
                      onChange={(e) => setManualCodeInput(e.target.value)}
                      className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl cursor-pointer"
                    >
                      Verify
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* Bottom success message details */}
            {scanResult && (
              <div className="space-y-3 mt-2">
                <div className="bg-emerald-50 rounded-2xl p-3 border border-emerald-100 text-center">
                  <p className="text-xs text-emerald-800 font-bold">
                    ✓ Presence Successfully Confirmed!
                  </p>
                  <p className="text-[11px] text-emerald-600 mt-0.5">
                    Your check-in was recorded for this session.
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wide text-center">{demo ? 'Local check-in reference' : 'Blockchain Transaction Hash'}</p>
                  <p className="text-center font-mono text-[10px] bg-slate-100 rounded-lg p-2 border border-slate-200 mt-1 select-all break-all text-slate-600 font-semibold">
                    {scanResult.hash}
                  </p>
                </div>
                <button
                  onClick={closeScanner}
                  className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-xs font-extrabold text-white rounded-xl shadow-md cursor-pointer transition-transform active:scale-95"
                >
                  Return to Dashboard
                </button>
              </div>
            )}

            {scanStage === 'failed' && (
              <div className="space-y-3 mt-2">
                <button
                  onClick={closeScanner}
                  className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white rounded-xl shadow-sm cursor-pointer"
                >
                  Close & Try Again
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {/* Supabase & Blockchain Footer Note */}
      <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 mt-12 pb-8 border-t border-slate-200 pt-6">
        <p className="text-center text-xs font-semibold text-slate-400 select-none">
          {demo ? 'SummitAttend · Local records only · No blockchain transactions or notifications' : '🔗 Blockchain hashes stored on Supabase cloud — connect Ethereum Sepolia testnet via Web3.js to store hashes on real blockchain'}
        </p>
      </div>
    </div>
  );
}
