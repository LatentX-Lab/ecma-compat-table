import { execFileSync } from 'node:child_process'
import { appendFileSync, copyFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { build } from './build.mts'

interface PullRequest {
    number: number
    user: { login: string }
    head: { ref: string, sha: string, repo: { full_name: string } | null }
}

const repository = process.env.GITHUB_REPOSITORY!
const [owner, project] = repository.split('/')
const previews: { number: number, url: string }[] = []

function run(command: string, ...args: string[]) {
    return execFileSync(command, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
}

function stage(tree: string, directory: string) {
    const source = mkdtempSync(join(tmpdir(), 'ecma-pages-'))
    try {
        extract(tree, source)
        // Only the compiler and configuration from main control preview builds.
        for (const config of ['tsconfig.json', 'tsconfig.browser.json']) {
            copyFileSync(config, join(source, config))
        }
        build(source, join(source, '_site'))
        cpSync(join(source, '_site'), directory, { recursive: true })
    } finally {
        rmSync(source, { recursive: true, force: true })
    }
}

function extract(tree: string, directory: string) {
    const files = run('git', 'ls-tree', '-rz', tree, '--', 'index.html', 'src', 'data', 'assets')
    for (const entry of files.split('\0')) {
        // Exclude symlinks, submodules and hidden files from the Pages artifact.
        const match = /^100[0-7]{3} blob ([a-f0-9]+)\t(.+)$/.exec(entry)
        if (!match || match[2].split('/').some(part => part.startsWith('.'))) continue
        const path = directory + '/' + match[2]
        mkdirSync(dirname(path), { recursive: true })
        writeFileSync(path, execFileSync('git', ['cat-file', 'blob', match[1]], { maxBuffer: 32 * 1024 * 1024 }))
    }
}

stage('HEAD', '_site')
const pages: PullRequest[][] = JSON.parse(run('gh', 'api', '--paginate', '--slurp',
    `repos/${repository}/pulls?base=main&state=open&per_page=100`))

for (const { number, user, head } of pages.flat()) {
    if (head.repo?.full_name !== repository || user.login === 'dependabot[bot]') continue
    const parts = head.ref.split('/')
    if (parts.some(part => !part || part.startsWith('.') || part.includes('\\'))) continue

    const result = run('gh', 'api',
        `repos/${repository}/actions/workflows/validate-mapping.yml/runs?event=pull_request&head_sha=${head.sha}&per_page=1`,
        '--jq', '.workflow_runs[0].conclusion').trim()
    if (result !== 'success') continue

    // Merge in Git's object database without checking out or running PR code.
    let tree: string
    try {
        tree = run('git', 'merge-tree', '--write-tree', 'HEAD', head.sha).trim()
    } catch {
        console.warn(`Skipping PR #${number}: unable to merge with main`)
        continue
    }
    try {
        stage(tree, '_site/preview/' + head.ref)
    } catch (error) {
        console.warn(`Skipping PR #${number}: preview build failed`, error)
        continue
    }
    const branch = parts.map(part => encodeURIComponent(part).replaceAll('(', '%28').replaceAll(')', '%29')).join('/')
    previews.push({ number, url: `https://${owner.toLowerCase()}.github.io/${project}/preview/${branch}/` })
}

appendFileSync(process.env.GITHUB_OUTPUT!, `previews=${JSON.stringify(previews)}\n`)
