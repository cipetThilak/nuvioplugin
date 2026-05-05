const { getStreams } = require('./providers/testprovider.js');

getStreams('550', 'movie').then(function(streams) {
  console.log('✅ SUCCESS - Streams found:', streams.length);
  streams.forEach(function(s) {
    console.log(' -', s.title, '|', s.url);
  });
}).catch(function(err) {
  console.error('❌ ERROR:', err);
});