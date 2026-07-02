// Isaidub Scraper for Nuvio
// ✅ Promise-based ONLY — no async/await (Hermes/React Native compatible)
// ✅ No for...of loops
// ✅ No spread operator
// ✅ No default parameter with new Set()
// ✅ Fixed finalUrl scope bug
// ✅ Fixed export bug

var cheerio = require('cheerio-without-node-native');

var TMDB_API_KEY = '1b3113663c9004682ed61086cf967c44';
var TMDB_BASE_URL = 'https://api.themoviedb.org/3';

var MIRROR_DOMAINS = [
  'https://isaidub.love',
  'https://isaidub.vip',
  'https://isaidub.com',
  'https://isaidub.net',
  'https://isaidub.in',
  'https://isaidub.xyz'
];

var MAIN_URL = MIRROR_DOMAINS[0];

var HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
  'Referer': MAIN_URL + '/'
};

// =============================================================================
// UTILS
// =============================================================================

function fetchWithTimeout(url, options, timeout) {
  timeout = timeout || 10000;
  options = options || {};
  console.log('[Fetch] ' + url);
  return new Promise(function(resolve, reject) {
    var timer = setTimeout(function() {
      reject(new Error('Request timeout after ' + timeout + 'ms'));
    }, timeout);
    fetch(url, options)
      .then(function(res) { clearTimeout(timer); resolve(res); })
      .catch(function(err) { clearTimeout(timer); reject(err); });
  });
}

function normalizeTitle(title) {
  if (!title) return '';
  return title.toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function toTitleCase(str) {
  if (!str) return '';
  return str.toLowerCase().split(' ').map(function(word) {
    return word.charAt(0).toUpperCase() + word.slice(1);
  }).join(' ');
}

function toSlug(str) {
  if (!str) return '';
  return str.toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function calculateTitleSimilarity(title1, title2) {
  var norm1 = normalizeTitle(title1);
  var norm2 = normalizeTitle(title2);
  if (norm1 === norm2) return 1.0;
  if (norm1.length > 5 && norm2.length > 5) {
    if (norm2.includes(norm1) || norm1.includes(norm2)) return 0.9;
  }
  var words1 = norm1.split(/\s+/).filter(function(w) { return w.length > 2; });
  var words2 = norm2.split(/\s+/).filter(function(w) { return w.length > 2; });
  if (!words1.length || !words2.length) return 0;
  var hits = words1.filter(function(w) { return words2.indexOf(w) !== -1; }).length;
  var union = words1.length + words2.length - hits;
  return hits / union;
}

function unpack(p, a, c, k) {
  while (c--) {
    if (k[c]) {
      p = p.replace(new RegExp('\\b' + c.toString(a) + '\\b', 'g'), k[c]);
    }
  }
  return p;
}

function findBestTitleMatch(mediaInfo, searchResults) {
  if (!searchResults || searchResults.length === 0) return null;
  var targetYear = mediaInfo.year ? parseInt(mediaInfo.year) : null;
  var bestMatch = null;
  var bestScore = 0;

  for (var i = 0; i < searchResults.length; i++) {
    var result = searchResults[i];
    var score = calculateTitleSimilarity(mediaInfo.title, result.title);
    if (targetYear) {
      if (result.title.includes(targetYear.toString())) score += 0.2;
      else {
        var yearMatch = result.title.match(/\((\d{4})\)/);
        if (yearMatch && parseInt(yearMatch[1]) !== targetYear) score -= 0.1;
      }
    }
    if (score > bestScore) { bestScore = score; bestMatch = result; }
  }

  if (bestMatch && bestScore > 0.45) {
    console.log('[Isaidub] Best match: "' + bestMatch.title + '" (score: ' + bestScore.toFixed(2) + ')');
    return bestMatch;
  }
  return null;
}

function formatStreamTitle(mediaInfo, stream) {
  var quality = stream.quality || 'Unknown';
  var title   = toTitleCase(mediaInfo.title || 'Unknown');
  var year    = mediaInfo.year || '';

  var size = stream.size || '';
  if (!size) {
    var sizeMatch = stream.text ? stream.text.match(/(\d+(?:\.\d+)?\s*(?:GB|MB))/i) : null;
    if (sizeMatch) size = sizeMatch[1];
  }

  var type = '';
  var searchString = ((stream.text || '') + ' ' + (stream.url || '')).toLowerCase();
  if (searchString.includes('bluray') || searchString.includes('brrip')) type = 'BluRay';
  else if (searchString.includes('web-dl')) type = 'WEB-DL';
  else if (searchString.includes('webrip')) type = 'WEBRip';
  else if (searchString.includes('hdrip')) type = 'HDRip';
  else if (searchString.includes('dvdrip')) type = 'DVDRip';
  else if (searchString.includes('bdrip')) type = 'BDRip';
  else if (searchString.includes('hdtv')) type = 'HDTV';

  var seInfo = '';
  var sMatch = searchString.match(/season\s*(\d+)/i);
  var eMatch = searchString.match(/epi\s*(\d+)|episode\s*(\d+)/i);
  if (sMatch) seInfo += ' S' + sMatch[1].padStart(2, '0');
  if (eMatch) seInfo += ' E' + (eMatch[1] || eMatch[2]).padStart(2, '0');
  if (!seInfo) {
    var slugParts = searchString.match(/s(\d+)e(\d+)|s(\d+)\s*e(\d+)/i);
    if (slugParts) {
      seInfo = ' S' + (slugParts[1] || slugParts[3]).padStart(2, '0') +
               ' E' + (slugParts[2] || slugParts[4]).padStart(2, '0');
    }
  }

  // ✅ Use Object.keys() instead of for...of Object.entries()
  var langMarkers = {
    'MULTI AUDIO': /multi/i,
    'HINDI':       /hindi/i,
    'TELUGU':      /telugu/i,
    'MALAYALAM':   /malayalam/i,
    'KANNADA':     /kannada/i,
    'ENGLISH':     /english|eng/i,
    'TAMIL':       /tamil/i
  };
  var language = 'TAMIL';
  var langKeys = Object.keys(langMarkers);
  for (var li = 0; li < langKeys.length; li++) {
    if (langMarkers[langKeys[li]].test(searchString)) {
      language = langKeys[li];
      break;
    }
  }

  var typeLine = type ? ('📹: ' + type + '\n') : '';
  var sizeLine = size ? ('💾: ' + size + '\n') : '';
  var yearStr  = (year && year !== 'N/A') ? (' ' + year) : '';

  return 'Isaidub (Instant) (' + quality + ')\n' +
    typeLine +
    '📼: ' + title + yearStr + seInfo + ' ' + quality + '\n' +
    sizeLine +
    '🌐: ' + language;
}

// ✅ Fix Bug 7: safely append ?stream=1
function appendStream(url) {
  if (!url) return url;
  return url.includes('?') ? url + '&stream=1' : url + '?stream=1';
}

// =============================================================================
// FIND WORKING DOMAIN
// =============================================================================

function findWorkingDomain() {
  console.log('\n========== Checking Mirrors ==========');

  function tryNext(index) {
    if (index >= MIRROR_DOMAINS.length) {
      return Promise.reject(new Error('No working Isaidub mirror found.'));
    }
    var domain = MIRROR_DOMAINS[index];
    console.log('[CHECKING] ' + domain);
    return fetchWithTimeout(domain, { headers: HEADERS }, 5000)
      .then(function(res) {
        if (res.ok) {
          MAIN_URL = domain;
          HEADERS.Referer = domain + '/';
          console.log('[WORKING] ' + domain);
          console.log('=====================================\n');
          return domain;
        }
        return tryNext(index + 1);
      })
      .catch(function() {
        console.log('[FAILED] ' + domain);
        return tryNext(index + 1);
      });
  }

  return tryNext(0);
}

// =============================================================================
// TMDB
// =============================================================================

function getTMDBDetails(tmdbId, mediaType) {
  var type = mediaType === 'movie' ? 'movie' : 'tv';
  var url  = TMDB_BASE_URL + '/' + type + '/' + tmdbId + '?api_key=' + TMDB_API_KEY;
  return fetchWithTimeout(url, {}, 8000)
    .then(function(res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    })
    .then(function(data) {
      var info = {
        title: data.title || data.name || '',
        year:  ((data.release_date || data.first_air_date || '').split('-')[0]) || ''
      };
      console.log('[Isaidub] TMDB Info: "' + info.title + '" (' + (info.year || 'N/A') + ')');
      return info;
    });
}

function searchTMDBByTitle(title, mediaType) {
  var type = mediaType === 'movie' ? 'movie' : 'tv';
  var url  = TMDB_BASE_URL + '/search/' + type + '?api_key=' + TMDB_API_KEY + '&query=' + encodeURIComponent(title);
  console.log('[Isaidub] Searching TMDB for: "' + title + '"');
  return fetchWithTimeout(url, {}, 8000)
    .then(function(res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    })
    .then(function(data) {
      if (data.results && data.results.length > 0) {
        var r = data.results[0];
        var info = {
          title: r.title || r.name || title,
          year:  ((r.release_date || r.first_air_date || '').split('-')[0]) || ''
        };
        console.log('[Isaidub] TMDB result: "' + info.title + '" (' + (info.year || 'N/A') + ')');
        return info;
      }
      return { title: title, year: '' };
    })
    .catch(function(err) {
      console.error('[Isaidub] TMDB search error: ' + err.message);
      return { title: title, year: '' };
    });
}

// =============================================================================
// SEARCH
// =============================================================================

function search(query, year, mediaType) {
  if (!year) {
    var yearMatch = query.match(/\b(19|20)\d{2}\b/);
    if (yearMatch) {
      year = yearMatch[0];
      query = query.replace(year, '').trim();
    }
  }
  console.log('[Isaidub] Searching for: "' + query + '" (year: ' + (year || 'any') + ', type: ' + mediaType + ')');

  var baseTitle = query.replace(/[^a-zA-Z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  var slugBase  = baseTitle.toLowerCase().replace(/\s+/g, '-');
  var guesses   = [];

  if (mediaType === 'tv') {
    var tvSuffixes = ['-tamil-dubbed-web-series', '-web-series'];
    for (var ti = 0; ti < tvSuffixes.length; ti++) {
      var ts = tvSuffixes[ti];
      if (year) {
        guesses.push(MAIN_URL + '/movie/' + slugBase + '-' + year + ts + '/');
        guesses.push(MAIN_URL + '/movie/' + slugBase + ts + '/');
      } else {
        guesses.push(MAIN_URL + '/movie/' + slugBase + ts + '/');
      }
    }
  } else {
    var suffixes = ['-tamil-dubbed-movie', '-hindi-dubbed-movie', '-movie'];
    for (var si = 0; si < suffixes.length; si++) {
      var s = suffixes[si];
      if (year) {
        guesses.push(MAIN_URL + '/movie/' + slugBase + '-' + year + s + '/');
        guesses.push(MAIN_URL + '/movie/' + slugBase + '-' + year + '/');
      }
      guesses.push(MAIN_URL + '/movie/' + slugBase + s + '/');
      guesses.push(MAIN_URL + '/movie/' + slugBase + '-2024' + s + '/');
      guesses.push(MAIN_URL + '/movie/' + slugBase + '-2025' + s + '/');
    }
  }

  console.log('[Isaidub] Trying ' + guesses.length + ' guessed URLs...');
  var results = [];

  function tryGuess(index) {
    if (index >= guesses.length) return Promise.resolve(results);
    var guessUrl = guesses[index];
    console.log('[CHECKING] ' + guessUrl);

    return fetchWithTimeout(guessUrl, { headers: HEADERS }, 5000)
      .then(function(res) {
        if (!res.ok) return tryGuess(index + 1);
        return res.text().then(function(pageHtml) {
          var $ = cheerio.load(pageHtml);
          var pageTitle = $('title').text().trim();
          if (!pageTitle || pageTitle.includes('404')) return tryGuess(index + 1);

          console.log('[FOUND] ' + guessUrl);
          var titleMatch = pageTitle.match(/^(.+?)\s*\(/);
          var foundTitle = titleMatch
            ? titleMatch[1].replace(/\s*Tamil Dubbed Movie$/i, '').trim()
            : baseTitle;
          var foundYearMatch = pageTitle.match(/\((\d{4})\)/);
          var foundYear = foundYearMatch ? foundYearMatch[1] : year;

          results.push({
            title: foundTitle + (foundYear ? ' (' + foundYear + ')' : ''),
            href:  guessUrl,
            foundYear: foundYear,
            isGuessed: true
          });
          return results; // stop after first hit
        });
      })
      .catch(function(e) {
        console.log('[FAILED] ' + guessUrl + ' - ' + e.message);
        return tryGuess(index + 1);
      });
  }

  return tryGuess(0).then(function(results) {
    if (results.length > 0) {
      console.log('[Isaidub] Found ' + results.length + ' total links');
      return results;
    }

    // Fallback: latest movies page
    console.log('[Isaidub] No direct matches, checking latest movies page...');
    var latestUrl = mediaType === 'tv'
      ? MAIN_URL + '/tamil-dubbed-web-series/'
      : MAIN_URL + '/tamil-dubbed-movies-collections/';

    return fetchWithTimeout(latestUrl, { headers: HEADERS }, 6000)
      .then(function(res) {
        if (!res.ok) return [];
        return res.text().then(function(html) {
          var $ = cheerio.load(html);
          var fallbackResults = [];
          $('a[href*="/movie/"]').each(function(i, el) {
            var href = $(el).attr('href') || '';
            var text = $(el).text().trim();
            if (!href || href.includes('/genre/') || href.match(/\/\d+\/$/) || href.endsWith('-movies/')) return;
            if (text.length < 3) return;
            var fullUrl = href.startsWith('http') ? href : (MAIN_URL + href);
            var already = fallbackResults.some(function(r) { return r.href === fullUrl; });
            if (!already) fallbackResults.push({ title: text, href: fullUrl });
          });
          console.log('[Isaidub] Found ' + fallbackResults.length + ' total links');
          return fallbackResults;
        });
      })
      .catch(function() { return []; });
  });
}

// =============================================================================
// EXTRACTORS
// =============================================================================

function extractFromGenericEmbed(embedUrl, hostName) {
  var embedBase = '';
  try { embedBase = new URL(embedUrl).origin; } catch(e) {}

  return fetchWithTimeout(embedUrl, {
    headers: Object.assign({}, HEADERS, { Referer: MAIN_URL })  // ✅ no spread
  }, 8000)
    .then(function(res) {
      var contentType = res.headers.get('content-type') || '';
      if (contentType.includes('video/')) {
        console.log('[Isaidub] Direct video response: ' + res.url);
        return res.url;
      }
      return res.text().then(function(html) {
        var $ = cheerio.load(html);

        var videoSrc = null;
        $('video source, video').each(function(i, el) {
          if (!videoSrc) videoSrc = $(el).attr('src');
        });
        if (videoSrc) return videoSrc;

        var m3u8 = html.match(/https?:\/\/[^\s"']+\.m3u8[^\s"']*/i);
        if (m3u8) return m3u8[0];

        // Unpack obfuscated JS
        var unpacked = html;
        var packerMatch = html.match(/eval\(function\(p,a,c,k,e,d\)\{[\s\S]*?\}\s*\(([\s\S]*?)\)\s*\)/);
        if (packerMatch) {
          var rawArgs = packerMatch[1].trim();
          var pMatch  = rawArgs.match(/^'([\s\S]*)',\s*(\d+),\s*(\d+),\s*'([\s\S]*?)'\.split\(/);
          if (pMatch) {
            try {
              unpacked += '\n' + unpack(pMatch[1], parseInt(pMatch[2]), parseInt(pMatch[3]), pMatch[4].split('|'));
            } catch(e) { /* ignore */ }
          }
        }

        var patterns = [
          /["']hls[2-4]["']\s*:\s*["']([^"']+)["']/gi,
          /sources\s*:\s*\[\s*{\s*file\s*:\s*["']([^"']+)["']/gi,
          /https?:\/\/[^\s"']+\.m3u8[^\s"']*/gi,
          /https?:\/\/[^\s"']+\.mp4[^\s"']*/gi,
          /(?:source|file|src)\s*[:=]\s*["']([^"']+\.(?:m3u8|mp4)[^"']*)["']/gi,
        ];

        var found = [];
        for (var pi = 0; pi < patterns.length; pi++) {
          var matches = unpacked.match(patterns[pi]) || [];
          for (var mi = 0; mi < matches.length; mi++) {
            var match    = matches[mi];
            var videoUrl = match;
            var kvMatch  = match.match(/["']:[ ]*["']([^"']+)["']/);
            if (kvMatch) videoUrl = kvMatch[1];
            else {
              var qm = match.match(/["']([^"']+)["']/);
              if (qm) videoUrl = qm[1];
            }
            var absMatch = videoUrl.match(/https?:\/\/[^\s"']+/);
            if (absMatch) videoUrl = absMatch[0];
            videoUrl = videoUrl.replace(/[\\"'\)\]]+$/, '');
            if (!videoUrl || videoUrl.length < 5) continue;
            if (videoUrl.includes('google.com') || videoUrl.includes('youtube.com')) continue;
            if (videoUrl.startsWith('/') && !videoUrl.startsWith('//')) videoUrl = embedBase + videoUrl;
            found.push(videoUrl);
          }
        }

        if (found.length > 0) {
          found.sort(function(a, b) {
            var aM = a.toLowerCase().includes('.m3u8');
            var bM = b.toLowerCase().includes('.m3u8');
            if (aM !== bM) return bM ? 1 : -1;
            return a.length - b.length;
          });
          return found[0];
        }
        return null;
      });
    })
    .catch(function(err) {
      console.error('[Isaidub] Generic embed error: ' + err.message);
      return null;
    });
}

function extractFromStreamPage(embedUrl, seenUrls) {
  console.log('[Isaidub] Extracting from stream page: ' + embedUrl);
  return fetchWithTimeout(embedUrl, {
    headers: Object.assign({}, HEADERS, { Referer: MAIN_URL })  // ✅ no spread
  }, 12000)
    .then(function(res) {
      var contentType = res.headers.get('content-type') || '';
      if (contentType.includes('video/')) {
        console.log('[Isaidub] Direct video via redirect: ' + res.url);
        return res.url;
      }
      return res.text().then(function(html) {
        var $ = cheerio.load(html);

        var videoSrc = null;
        $('video source, video').each(function(i, el) {
          if (!videoSrc) videoSrc = $(el).attr('src');
        });
        if (videoSrc) return videoSrc;

        var m3u8 = html.match(/https?:\/\/[^\s"']+\.m3u8[^\s"']*/i);
        if (m3u8) return m3u8[0];

        var mp4 = html.match(/https?:\/\/[^\s"']+\.mp4[^\s"']*/i);
        if (mp4) return mp4[0];

        var watchLink = $('a:contains("Watch Online"), a:contains("Stream"), a:contains("Server")').attr('href');
        if (watchLink) {
          var nextUrl = watchLink.startsWith('http') ? watchLink : (new URL(embedUrl).origin + watchLink);
          if (nextUrl !== embedUrl && !nextUrl.includes('ads')) {
            return extractDirectStream(nextUrl, seenUrls);
          }
        }
        return null;
      });
    })
    .catch(function(err) {
      console.error('[Isaidub] Stream page error: ' + err.message);
      return null;
    });
}

// ✅ Bug 4 fixed: no default parameter with new Set()
function extractDirectStream(embedUrl, seenUrls) {
  if (!seenUrls) seenUrls = {};  // use plain object instead of Set
  console.log('\n[EMBED] ' + embedUrl);
  if (seenUrls[embedUrl]) return Promise.resolve(null);
  seenUrls[embedUrl] = true;
  if (Object.keys(seenUrls).length > 5) return Promise.resolve(null);

  var hostname = '';
  try { hostname = new URL(embedUrl).hostname.toLowerCase(); } catch(e) {}
  console.log('[HOST] ' + hostname);

  if (hostname.includes('onestream.today') || hostname.includes('onestream.watch') ||
      hostname.includes('dubmv.top') || hostname.includes('dubshare.one') ||
      hostname.includes('uptodub.ch') || hostname.includes('dubpage.xyz')) {
    return extractFromStreamPage(embedUrl, seenUrls);
  }
  return extractFromGenericEmbed(embedUrl, hostname);
}

// =============================================================================
// PAGE PARSERS
// =============================================================================

function parseMoviePage(url, depth, contextText, season, episode) {
  depth = depth || 0;
  contextText = contextText || '';
  if (depth > 5) return Promise.resolve([]);

  console.log('[Isaidub] Parsing page (depth ' + depth + ', S: ' + (season || 'any') + ', E: ' + (episode || 'any') + '): ' + url);

  return fetchWithTimeout(url, { headers: HEADERS }, 8000)
    .then(function(res) { return res.text(); })
    .then(function(html) {
      var $ = cheerio.load(html);
      var pageTitle = $('title').text().trim() || '';
      var combinedContext = (contextText + ' ' + pageTitle).trim();
      var downloadLinks = [];

      $('a').each(function(i, el) {
        var href = $(el).attr('href') || '';
        var text = $(el).text().trim();
        if (!href.includes('/download/page/')) return;

        if (season) {
          var otherSeasonMatch = (combinedContext + ' ' + text).match(/(?:season|s)\s*0*(\d+)\b/i);
          if (otherSeasonMatch && parseInt(otherSeasonMatch[1]) !== parseInt(season)) return;
        }
        if (episode) {
          var ePattern = new RegExp('(?:epi|episode|e)\\s*0*' + episode + '\\b', 'i');
          if (!ePattern.test(text) && !ePattern.test(combinedContext)) return;
        }

        var fullUrl = href.startsWith('http') ? href : (MAIN_URL + href);
        var qualityMatch = text.match(/\b(360p|480p|720p|1080p|4K)\b/i);
        var quality = qualityMatch ? qualityMatch[0] : 'HD';
        downloadLinks.push({ url: fullUrl, quality: quality, type: 'download', text: (combinedContext + ' ' + text).trim() });
      });

      if (downloadLinks.length > 0) {
        console.log('[Isaidub] Found ' + downloadLinks.length + ' download links');
        return downloadLinks;
      }

      // Look for sub-links
      var subLinks = [];
      var keywords = ['360p','480p','720p','1080p','4K','hd','dvd','scr','rip','bluray','brrip','web','webrip','original','season','episode','epi'];
      $('a').each(function(i, el) {
        var href = $(el).attr('href') || '';
        var text = $(el).text().trim().toLowerCase();
        if (!href || href === '/' || href === '#') return;
        if (!href.includes('/movie/') && !href.match(/\/\d+\/$/)) return;

        var isMatch = false;
        for (var ki = 0; ki < keywords.length; ki++) {
          if (text.includes(keywords[ki])) { isMatch = true; break; }
        }
        if (!isMatch && text.match(/\d+x\d+/)) isMatch = true;
        if (!isMatch) return;

        if (season) {
          var sMatch = text.match(/season\s*(\d+)/i);
          if (sMatch && parseInt(sMatch[1]) !== parseInt(season)) return;
        }
        var fullUrl = href.startsWith('http') ? href : (MAIN_URL + href);
        subLinks.push({ url: fullUrl, text: $(el).text().trim() });
      });

      if (subLinks.length === 0) return [];
      console.log('[Isaidub] Found ' + subLinks.length + ' sub-links, following...');

      // Follow sub-links sequentially
      var streams = [];
      function followNext(index) {
        if (index >= subLinks.length || streams.length >= 10) return Promise.resolve(streams);
        return parseMoviePage(subLinks[index].url, depth + 1, (combinedContext + ' ' + subLinks[index].text).trim(), season, episode)
          .then(function(found) {
            found.forEach(function(s) { streams.push(s); });
            return followNext(index + 1);
          });
      }
      return followNext(0);
    })
    .catch(function(err) {
      console.error('[Isaidub] Page parse error: ' + err.message);
      return [];
    });
}

function extractFinalDownloadUrl(downloadPageUrl) {
  console.log('[Isaidub] Extracting final URL from: ' + downloadPageUrl);
  return fetchWithTimeout(downloadPageUrl, { headers: HEADERS }, 10000)
    .then(function(res) { return res.text(); })
    .then(function(html) {
      var $ = cheerio.load(html);

      var size = null;
      var sizeMatch = html.match(/File Size:<\/strong>\s*([^<]+)/i);
      if (sizeMatch) size = sizeMatch[1].trim();

      var downloadLinks = [];
      $('a').each(function(i, el) {
        var href = $(el).attr('href') || '';
        var text = $(el).text().trim().toLowerCase();
        if (!href || href.includes('isaidub.love') || href.startsWith('#')) return;
        if (text.includes('watch online') || text.includes('download') ||
            text.includes('server') || href.includes('dubmv.top') ||
            href.includes('onestream.today')) {
          var fullUrl = href.startsWith('http') ? href : ('https:' + href);
          downloadLinks.push(fullUrl);
        }
      });

      if (downloadLinks.length > 0) {
        var downloadUrl = downloadLinks[0];
        var needsExtraction = downloadUrl.includes('dubmv.top/') ||
          downloadUrl.includes('onestream.today/') ||
          downloadUrl.includes('uptodub.ch/') ||
          downloadUrl.includes('dubpage.xyz/');
        return { url: downloadUrl, needsExtraction: needsExtraction, size: size };
      }
      return null;
    })
    .catch(function(err) {
      console.error('[Isaidub] extractFinalDownloadUrl error: ' + err.message);
      return null;
    });
}

// =============================================================================
// PROCESS STREAMS
// =============================================================================

function processOneStream(stream, mediaInfo) {
  if (stream.type !== 'download') return Promise.resolve(null);

  return extractFinalDownloadUrl(stream.url)
    .then(function(result) {
      if (!result) return null;
      var size = result.size;

      if (result.needsExtraction) {
        return extractDirectStream(result.url, null)
          .then(function(directUrl) {
            if (!directUrl) return null;
            return {
              name:     'Isaidub',
              title:    formatStreamTitle(mediaInfo, Object.assign({}, stream, { size: size })),
              url:      appendStream(directUrl),
              quality:  stream.quality,
              size:     size || 'Unknown',
              headers:  { Referer: MAIN_URL, 'User-Agent': HEADERS['User-Agent'] },
              provider: 'isaidub'
            };
          });
      }

      return {
        name:     'Isaidub',
        title:    formatStreamTitle(mediaInfo, Object.assign({}, stream, { size: size })),
        url:      appendStream(result.url),
        quality:  stream.quality,
        size:     size || 'Unknown',
        headers:  { Referer: MAIN_URL, 'User-Agent': HEADERS['User-Agent'] },
        provider: 'isaidub'
      };
    })
    .catch(function(err) {
      console.warn('[Isaidub] processOneStream error: ' + err.message);
      return null;
    });
}

function processStreams(rawStreams, mediaInfo) {
  var limited = rawStreams.slice(0, 10);
  var results = [];

  function processNext(index) {
    if (index >= limited.length || results.length >= 5) return Promise.resolve(results);
    return processOneStream(limited[index], mediaInfo)
      .then(function(stream) {
        if (stream) results.push(stream);
        return processNext(index + 1);
      });
  }
  return processNext(0);
}

// =============================================================================
// MAIN
// =============================================================================

function getStreams(tmdbId, mediaType, season, episode) {
  mediaType = mediaType || 'movie';
  if (mediaType === 'movie') { season = null; episode = null; }
  console.log('[Isaidub] Processing ' + mediaType + ' ' + tmdbId + ' (S:' + season + ', E:' + episode + ')');

  // Step 1: find working domain
  return findWorkingDomain()
    .then(function() {
      // Step 2: get media info from TMDB
      var isNumericId = /^\d+$/.test(tmdbId);
      var mediaInfoPromise;

      if (isNumericId) {
        mediaInfoPromise = getTMDBDetails(tmdbId, mediaType)
          .catch(function() { return { title: tmdbId, year: '' }; });
      } else {
        mediaInfoPromise = searchTMDBByTitle(tmdbId, mediaType)
          .catch(function() { return { title: tmdbId, year: '' }; });
      }

      return mediaInfoPromise;
    })
    .then(function(mediaInfo) {
      console.log('[Isaidub] Looking for: "' + mediaInfo.title + '" (' + (mediaInfo.year || 'N/A') + ')');

      // Step 3: search
      return search(mediaInfo.title, mediaInfo.year, mediaType)
        .then(function(searchResults) {
          var bestMatch = findBestTitleMatch(mediaInfo, searchResults);
          if (!bestMatch) {
            console.warn('[Isaidub] No matching title found');
            return [];
          }

          // Step 4: parse movie page
          return parseMoviePage(bestMatch.href, 0, '', season, episode)
            .then(function(rawStreams) {
              if (rawStreams.length === 0) return [];
              console.log('[Isaidub] Extracting streams from ' + rawStreams.length + ' links...');
              return processStreams(rawStreams, mediaInfo);
            });
        });
    })
    .then(function(streams) {
      console.log('[Isaidub] Found ' + streams.length + ' final streamable links');
      return streams;
    })
    .catch(function(err) {
      console.error('[Isaidub] getStreams failed: ' + err.message);
      return [];
    });
}

// =============================================================================
// EXPORT
// =============================================================================

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { getStreams: getStreams };
} else {
  global.getStreams = getStreams;  // ✅ Bug 3 fixed: was { getStreams }
}