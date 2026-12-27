// Zero-dependency static server for the offline browser demo (browsers refuse
// ES module imports from file://). Run from the repository root:
//   node examples/serve.mjs [port]   then open http://127.0.0.1:8080/examples/browser/
// Serves only files inside the repository, on the loopback interface.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, sep, extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const port = Number(process.argv[2] ?? 8080)
const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.md': 'text/plain' }

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  let file = resolve(root, '.' + path)
  if (path.endsWith('/')) file = resolve(file, 'index.html')
  if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403).end(); return }
  try {
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end('not found')
  }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/examples/browser/`))
