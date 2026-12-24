import type { Config } from 'stylelint';

const token = (prefix: string) => new RegExp(`^var\\(--${prefix}[\\w-]*\\)$`);
const keywords = ['inherit', 'transparent', 'currentcolor', 'none', '0'];

const disallowed = [
  'font',
  'float',
  'z-index',
  'backdrop-filter',
  'filter',
  'text-shadow',
  'box-shadow',
];

const config: Config = {
  extends: 'stylelint-config-standard',
  rules: {
    'custom-property-empty-line-before': null,
    'color-named': 'never',
    'color-no-hex': true,
    'declaration-no-important': true,
    'function-disallowed-list': [
      /^(rgb|hsl|hwb|lab|lch|oklab|oklch|color|color-mix)a?$/,
      /gradient$/,
    ],
    'unit-disallowed-list': [
      ['px', 'rem', 'em', 'vw', 'vh', 'ms', 's'],
      { ignoreMediaFeatureNames: { rem: ['width'] } },
    ],
    'media-feature-name-value-allowed-list': { width: ['48rem', '64rem'] },
    'property-disallowed-list': disallowed,
    'declaration-property-value-allowed-list': {
      '/color$/': [token(''), ...keywords],
      '/^(fill|stroke)$/': [token(''), ...keywords],
      'font-family': [token('font')],
      'font-size': [token('text-')],
      'font-weight': [token('weight-')],
      'line-height': [token('leading-')],
      'letter-spacing': [token('tracking-')],
      'border-radius': [token('radius-'), '0', '50%'],
    },
    'selector-max-id': 0,
    'selector-max-specificity': '0,2,1',
    'selector-class-pattern': '^[a-z][a-zA-Z]*$',
  },
  overrides: [
    {
      files: ['src/tokens.css'],
      rules: { 'function-disallowed-list': null, 'unit-disallowed-list': null },
    },
    {
      // Font faces have to spell out the names and weights that the tokens then point to.
      files: ['src/fallback.css'],
      rules: { 'declaration-property-value-allowed-list': null },
    },
    {
      files: ['src/ui/Dialog.module.css'],
      rules: {
        'property-disallowed-list': disallowed.filter((property) => property !== 'box-shadow'),
        'declaration-property-value-allowed-list': { 'box-shadow': [token('shadow-')] },
      },
    },
  ],
};

export default config;
