import {readFileSync,readdirSync} from 'node:fs'
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [{
    name: 'local-vision-runtime',
    buildStart() {
      for (const name of readdirSync('node_modules/@mediapipe/tasks-vision/wasm')) {
        this.emitFile({type:'asset',fileName:'vision/'+name,source:readFileSync('node_modules/@mediapipe/tasks-vision/wasm/'+name)})
      }
    },
    configureServer(server) {
      server.middlewares.use('/vision', (req,res,next)=>{
        if (!/^\/vision_wasm_(nosimd_)?internal\.(wasm|js)$/.test(req.url)) return next()
        res.setHeader('Content-Type',req.url.endsWith('.wasm')?'application/wasm':'text/javascript')
        res.end(readFileSync('node_modules/@mediapipe/tasks-vision/wasm'+req.url))
      })
    }
  }],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
});
