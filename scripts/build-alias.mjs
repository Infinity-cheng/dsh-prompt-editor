/**
 * Build the unscoped alias package from the canonical scoped package.
 *
 * Both packages are self-contained: the alias is not a wrapper and does not
 * depend on @infinity_cheng/dsh-prompt-editor. Only package identity, the
 * loader row name, and install-facing README text differ.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.join(root, 'dist', 'dsh-prompt-editor')
const alias = 'dsh-prompt-editor'
const scoped = '@infinity_cheng/dsh-prompt-editor'
const files = [
  'index.js',
  'client.js',
  'rules.mjs',
  'package.json',
  'cordis.patch.yml',
  'icon.svg',
  'LICENSE',
  'README.md',
]

fs.rmSync(out, { recursive: true, force: true })
fs.mkdirSync(out, { recursive: true })
for (const file of files) {
  fs.copyFileSync(path.join(root, file), path.join(out, file))
}
fs.cpSync(path.join(root, 'locale'), path.join(out, 'locale'), { recursive: true })

// The lazy-CJS client bundle registers a factory id; it must match the package
// name or DSH registers the alias under the scoped factory id as well.
const client = fs.readFileSync(path.join(root, 'client.js'), 'utf8')
const aliasClient = client.replace(`id: '${scoped}'`, `id: '${alias}'`)
if (aliasClient === client) throw new Error('client factory id not found')
fs.writeFileSync(path.join(out, 'client.js'), aliasClient)

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const aliasVersion = JSON.parse(fs.readFileSync(path.join(root, 'scripts', 'alias-version.json'), 'utf8'))
pkg.name = alias
pkg.version = aliasVersion.version
pkg.repository = {
  type: 'git',
  url: 'git+https://github.com/Infinity-cheng/dsh-prompt-editor.git',
}
pkg.homepage = 'https://github.com/Infinity-cheng/dsh-prompt-editor#readme'
pkg.bugs = { url: 'https://github.com/Infinity-cheng/dsh-prompt-editor/issues' }
delete pkg.scripts
fs.writeFileSync(path.join(out, 'package.json'), JSON.stringify(pkg, null, 2) + '\n')

const patch = fs.readFileSync(path.join(root, 'cordis.patch.yml'), 'utf8')
const aliasPatch = patch.replaceAll(scoped, alias)
if (!aliasPatch.includes(`name: '${alias}'`) && !aliasPatch.includes(`name: "${alias}"`)) {
  throw new Error('alias patch does not name the unscoped package')
}
fs.writeFileSync(path.join(out, 'cordis.patch.yml'), aliasPatch)

let readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8')
// The canonical README carries a notice telling users to switch to the alias;
// the alias README must not tell users to switch to itself.
readme = readme.replace(/<!-- legacy-scoped-notice:start -->[\s\S]*?<!-- legacy-scoped-notice:end -->\n?/, '')
readme = readme.replaceAll(scoped, alias)
readme = readme.replaceAll('（本次）', '')
// The canonical README advertises the alias; the alias README should not
// repeat that block (its whole install section already names the alias).
readme = readme.replace(/短名发行版（独立版本线[\s\S]*?```text\ndsh-prompt-editor@[^\n]*\n```\n?/, '')
readme = readme.replace(/\n{3,}/g, '\n\n')
const aliasChangelog = `### 0.1.0 独立发行\n\n- 首次发布 \`${alias}\`，功能对应 scoped \`${scoped}@${aliasVersion.basedOn}\`。\n- 短名包从此使用独立版本线；下面的 0.5.x 条目属于旧 scoped 包历史。\n\n`
readme = readme.replace(/^### 0\.5\./m, aliasChangelog + '### 0.5.')
const marker = '它只改草稿——**不发送、不执行**。'
if (!readme.includes(marker)) throw new Error('README marker not found')
readme = readme.replace(
  marker,
  `> 这是 \`${alias}\` 独立发行版，版本线从 ${aliasVersion.version} 开始（对应 scoped ${scoped}@${aliasVersion.basedOn}）。旧包仍在维护，二者不要同时安装。\n\n${marker}`,
)
fs.writeFileSync(path.join(out, 'README.md'), readme)

console.log(`built ${path.relative(root, out)} (${pkg.name}@${pkg.version})`)
