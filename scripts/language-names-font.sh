#!/bin/bash
# Makes the two small fonts in web/src/fonts. They hold only the words हिन्दी and ಕನ್ನಡ, for the language buttons.
# Without them every English page with those buttons downloads both full script fonts (210 KB) for two words.
#
#   python3 -m venv /tmp/fonttools && /tmp/fonttools/bin/pip install fonttools brotli
#   bash scripts/language-names-font.sh /tmp/fonttools/bin/pyftsubset
#
# Run it again when LANG_NAME in shared/i18n.ts changes. tests/language-names-font.test.ts fails until then.
set -eu
cd "$(dirname "$0")/.."
name() { node --experimental-strip-types --no-warnings -e "import('./shared/i18n.ts').then((m) => process.stdout.write(m.LANG_NAME.$1))"; }
subset() {
  "$1" "node_modules/@fontsource-variable/noto-sans-$2/files/noto-sans-$2-$2-wght-normal.woff2" \
    --text="$(name "$3")" --layout-features='*' --flavor=woff2 --output-file="web/src/fonts/name-$3.woff2"
}
subset "$1" devanagari hi
subset "$1" kannada kn
{ head -1 node_modules/@fontsource-variable/noto-sans-devanagari/LICENSE; cat node_modules/@fontsource-variable/noto-sans-kannada/LICENSE; } > web/src/fonts/OFL.txt
ls -l web/src/fonts
