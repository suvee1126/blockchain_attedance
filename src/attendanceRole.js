const roles = new Set(['admin', 'teacher', 'student'])
export function approvedRole(user, membership) {
  if (!user?.id || !user.email_confirmed_at || membership?.user_id !== user.id || membership.active !== true || !roles.has(membership.role)) return null
  return membership.role
}
export function protectedDestination(user, membership) {
  const role = approvedRole(user, membership)
  return role ? '/' + role : '/'
}
