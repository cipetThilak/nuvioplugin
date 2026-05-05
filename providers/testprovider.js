// src/testprovider/index.js
function getStreams(tmdbId, mediaType, seasonNum, episodeNum) {
  return new Promise(function(resolve) {
    var streams = [
      {
        name: "TestProvider",
        title: "Big Buck Bunny | 1080p",
        url: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
        quality: "1080p"
      },
      {
        name: "TestProvider",
        title: "Elephant Dream | 720p",
        url: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4",
        quality: "720p"
      },
      {
        name: "TestProvider",
        title: "For Bigger Blazes | 480p",
        url: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
        quality: "480p"
      }
    ];
    resolve(streams);
  });
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { getStreams };
} else {
  global.getStreams = getStreams;
}
