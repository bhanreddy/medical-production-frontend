const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const manifest = path.join(__dirname, 'web-reference.json');
const aliases = ['/sales', '/pos', '/patients', '/purchases/add'];
function files(base, dir = '') {
  return fs
    .readdirSync(path.join(base, dir), { withFileTypes: true })
    .flatMap((e) => {
      const rel = dir ? dir + '/' + e.name : e.name;
      return e.isDirectory() ? files(base, rel) : e.isFile() ? [rel] : [];
    })
    .sort();
}
function expoRoutes() {
  const result = new Map();
  for (const f of files(path.join(root, 'app'))) {
    if (!/\.[jt]sx?$/.test(f) || /(^|\/)(_layout|\+[^/]*)\./.test(f)) continue;
    const url =
      '/' +
      f
        .replace(/\.[jt]sx?$/, '')
        .split('/')
        .filter((x) => !/^\(.*\)$/.test(x))
        .join('/')
        .replace(/(^|\/)index$/, '')
        .replace(/\[([^\]]+)]/g, ':$1');
    if (result.has(url)) throw Error('Duplicate Expo route ' + url + ' in ' + result.get(url) + ' and ' + f);
    result.set(url, f);
  }
  return result;
}
function routes(source) {
  const tree = ts.createSourceFile('App.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let router;
  function walk(node) {
    if (ts.isCallExpression(node) && node.expression.getText() === 'createBrowserRouter')
      router = node.arguments[0];
    ts.forEachChild(node, walk);
  }
  walk(tree);
  const paths = [];
  function collect(list, parent) {
    if (!list || !ts.isArrayLiteralExpression(list))
      throw Error('Review router structure before updating the reference.');
    for (const node of list.elements) {
      if (!ts.isObjectLiteralExpression(node)) throw Error('Unsupported route ' + node.getText());
      const props = Object.fromEntries(node.properties.map((p) => [p.name?.getText(), p.initializer]));
      let segment = '';
      if (props.path) {
        if (ts.isStringLiteralLike(props.path)) segment = props.path.text;
        else if (props.path.getText() === 'getUserSubscriptionReturnPath()') segment = 'payment-return';
        else throw Error('Unsupported path expression ' + props.path.getText());
      }
      const url = (parent + '/' + segment).replace(/\/+/g, '/').replace(/\/$/, '') || '/';
      if (props.children) collect(props.children, url);
      else if (props.path || props.index) paths.push(url);
      else throw Error('Unrecognized route ' + node.getText());
    }
  }
  collect(router, '');
  if (!paths.length || new Set(paths).size !== paths.length) throw Error('Empty or duplicate web routes');
  return paths.sort();
}
function validate(paths) {
  const app = expoRoutes();
  const missing = [...paths, ...aliases].filter((p) => !app.has(p));
  if (missing.length) throw Error('Missing Expo routes ' + missing.join(', '));
}
const digest = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function main() {
  const update = process.argv.includes('--update');
  const snapshot = process.argv.includes('--snapshot');
  const web = process.env.WEB_REFERENCE && path.resolve(process.env.WEB_REFERENCE);
  const live = !snapshot && (web || update || process.argv.includes('--live'));
  const saved = fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, 'utf8')) : null;
  let reference = saved;
  if (live) {
    if (!web || !fs.existsSync(path.join(web, 'src/App.tsx')))
      throw Error('Set WEB_REFERENCE to an archived Vite checkout containing src/App.tsx.');
    const inputs = [
      ...files(web, 'src'),
      ...files(web, 'public'),
      'index.html',
      'package.json',
      'tailwind.config.js',
      'vite.config.ts',
    ];
    reference = {
      routes: routes(fs.readFileSync(path.join(web, 'src/App.tsx'), 'utf8')),
      sha256: Object.fromEntries(inputs.map((f) => [f, digest(path.join(web, f))])),
    };
  } else console.log('Checking stored reference only. Set WEB_REFERENCE for a live comparison.');
  if (!reference) throw Error('No saved reference');
  validate(reference.routes);
  for (const asset of [
    'login-medical-products-realistic',
    'login-pharmacist-realistic',
    'expiry-stock',
    'recall-inspection',
    'reorder-shortbook',
  ]) {
    const file = 'images/' + asset + '.png';
    if (digest(path.join(root, 'assets', file)) !== reference.sha256['public/' + file])
      throw Error('Asset differs from web ' + file);
  }
  if (update) fs.writeFileSync(manifest, JSON.stringify(reference, null, 2) + '\n');
  else {
    const changed = [...new Set([...Object.keys(saved.sha256), ...Object.keys(reference.sha256)])].filter(
      (f) => saved.sha256[f] !== reference.sha256[f],
    );
    if (changed.length || JSON.stringify(saved.routes) !== JSON.stringify(reference.routes))
      throw Error('Review web changes, port them and then update the reference.\n' + changed.join('\n'));
  }
  console.log(
    reference.routes.length +
      ' web routes, ' +
      aliases.length +
      ' legacy routes and 5 shared images checked. ' +
      Object.keys(reference.sha256).length +
      ' reference files.',
  );
}
if (require.main === module) main();
module.exports = { routes, expoRoutes, validate };
