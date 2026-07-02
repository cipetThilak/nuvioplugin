// const { getStreams } = require('./providers/moviesda.js');

// getStreams('Happy Raj', 'movie').then(function(streams) {
//   console.log('✅ SUCCESS - Streams found:', streams.length);
//   streams.forEach(function(s) {
//     console.log(' -', s.title, '|', s.url);
//   });
// }).catch(function(err) {
//   console.error('❌ ERROR:', err);
// });


// ─────────────────────────────────────────────────────────────
// LOCAL TEST FILE for Moviesda provider
// Run: node moviesdatest.js
//
// ⚠️  On your PC:
//   - TMDB API (api.themoviedb.org) may be blocked by network
//   - moviesda19.com may block server IPs
//   - This is NORMAL — it will work fine in Nuvio on your phone
//
// For local testing, pass the movie TITLE directly (not TMDB ID)
// ─────────────────────────────────────────────────────────────

// var provider = require('./providers/moviesda.js');
var provider = require('./providers/Isaidub.js');


// ── Change these to test different movies ──────────────────────
var TEST_TITLE     = 'Mortal Kombat II';   // movie title directly
var TEST_MEDIATYPE = 'movie';
// ──────────────────────────────────────────────────────────────

console.log('=== Moviesda Local Test ===');
console.log('Testing title: "' + TEST_TITLE + '"');
console.log('');

provider.getStreams(TEST_TITLE, TEST_MEDIATYPE, null, null)
  .then(function(streams) {
    if (!streams || streams.length === 0) {
      console.log('');
      console.log('⚠️  0 streams returned. Possible reasons:');
      // console.log('   1. moviesda19.com is blocking your PC IP (403)');
      // console.log('      → This is normal. Test on phone via Nuvio instead.');
      // console.log('   2. Movie title slug did not match any URL');
      // console.log('      → Try a different title or check the site manually.');
      // console.log('   3. Page HTML structure changed');
      // console.log('      → Check console logs above for clues.');
    } else {
      console.log('✅ Found ' + streams.length + ' stream(s):');
      console.log('');
      streams.forEach(function(s, i) {
        console.log('--- Stream ' + (i + 1) + ' ---');
        console.log('Title   : ' + s.title);
        console.log('Quality : ' + s.quality);
        console.log('URL     : ' + s.url);
        console.log('');
      });
    }
  })
  .catch(function(err) {
    console.error('❌ Error:', err.message);
  });