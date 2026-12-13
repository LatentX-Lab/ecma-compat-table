import { cpSync, readFileSync, writeFileSync } from 'node:fs'

// Pages stages static files from Git, including previews built by the workflow on main.
const header = '// Generated from app/index.mts by npm run build. Do not edit.\n'
const browserModule = readFileSync('.build/app/index.mjs', 'utf8')
writeFileSync('src/index.mjs', header + browserModule)

for (const path of ['src', 'assets', 'data', 'index.html']) {
    cpSync(path, '_site/' + path, { recursive: true })
}
