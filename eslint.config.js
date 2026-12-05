// ESLint flat config (kok). Yalniz ayar: ESLint henuz devDependency degil (planned).
// Kurulum ekip onayindan sonra: npm i -D eslint prettier   (kok package.json'a dokunur)
// Bu dosya harici paket import etmez; Node globalleri elle tanimlidir.
const nodeGloballeri = {
  console: 'readonly',
  process: 'readonly',
  Buffer: 'readonly',
  URL: 'readonly',
  setTimeout: 'readonly',
  clearTimeout: 'readonly',
  setInterval: 'readonly',
  clearInterval: 'readonly',
}

export default [
  {
    ignores: ['**/node_modules/**', '**/dist/**', '**/coverage/**', 'gateway/**', 'database/**', 'services/gateway/**'],
  },
  {
    files: ['**/*.{js,mjs}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: nodeGloballeri,
    },
    rules: {
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'no-undef': 'error',
      eqeqeq: ['warn', 'always'],
      'prefer-const': 'warn',
    },
  },
]
