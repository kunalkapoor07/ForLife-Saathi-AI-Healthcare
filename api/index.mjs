// Vercel runs a freshly bundled version of the whole Saathi application.
// The bundle embeds the web assets and SQL schema; secrets stay in Vercel.
import saathi from '../dist/index.mjs';

export default {
  fetch(request) {
    return saathi.fetch(request);
  },
};
