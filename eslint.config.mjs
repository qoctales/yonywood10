import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: [
      'dist/**/*',
      'node_modules/**/*',
      'src/**/*',
      'scripts/**/*',
      'public/**/*',
      'archive/**/*',
      '*.ts',
      '*.tsx',
      '*.js'
    ]
  },
  firebaseRulesPlugin.configs['flat/recommended']
];
