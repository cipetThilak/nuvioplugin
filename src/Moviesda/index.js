// Moviesda Scraper for Nuvio
// ✅ Promise-based ONLY — no async/await (Hermes/React Native compatible)
// ✅ Updated for moviesda19.com
// ✅ Page parsing logic from original working version
// ✅ Uses cheerio-without-node-native

var cheerio = require('cheerio-without-node-native');

var TMDB_API_KEY = '1b3113663c9004682ed61086cf967c44';
var TMDB_BASE_URL = 'https://api.themoviedb.org/3';
var MAIN_URL = 'https://moviesda32.com';

var HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Referer': MAIN_URL + '/',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.5',
};

// =============================================================================
// UTILS
// =============================================================================

function fetchWithTimeout(url, options, timeout) {
  timeout = timeout || 10000;
  options = options || {};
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

function calculateTitleSimilarity(title1, title2) {
  var norm1 = normalizeTitle(title1);
  var norm2 = normalizeTitle(title2);
  if (norm1 === norm2) return 1.0;
  if (norm1.includes(norm2) || norm2.includes(norm1)) return 0.9;
  var words1 = norm1.split(/\s+/).filter(function(w) { return w.length > 2; });
  var words2 = norm2.split(/\s+/).filter(function(w) { return w.length > 2; });
  if (!words1.length || !words2.length) return 0;
  var hits = words1.filter(function(w) { return words2.indexOf(w) !== -1; }).length;
  var union = words1.length + words2.length - hits;
  return hits / union;
}

function slugify(title) {
  return title.toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim();
}

function unpack(p, a, c, k) {
  while (c--) {
    if (k[c]) {
      p = p.replace(new RegExp('\\b' + c.toString(a) + '\\b', 'g'), k[c]);
    }
  }
  return p;
}

function detectQuality(text) {
  var m = (text || '').match(/\b(4K|2160p|1080p|720p|480p|360p)\b/i);
  return m ? m[0] : 'Unknown';
}

function detectLanguage(text) {
  text = (text || '').toLowerCase();
  if (/multi/.test(text)) return 'MULTI AUDIO';
  if (/hindi/.test(text)) return 'HINDI';
  if (/telugu/.test(text)) return 'TELUGU';
  if (/malayalam/.test(text)) return 'MALAYALAM';
  if (/kannada/.test(text)) return 'KANNADA';
  if (/english|eng/.test(text)) return 'ENGLISH';
  return 'TAMIL';
}

function formatStreamTitle(mediaInfo, stream) {
  var quality = stream.quality || 'Unknown';
  var title   = (mediaInfo && mediaInfo.title) ? mediaInfo.title : 'Unknown';
  var year    = (mediaInfo && mediaInfo.year)  ? mediaInfo.year  : '';

  var size = '';
  var sizeMatch = stream.text ? stream.text.match(/(\d+(?:\.\d+)?\s*(?:GB|MB))/i) : null;
  if (sizeMatch) size = sizeMatch[1];

  var type = '';
  var searchString = ((stream.text || '') + ' ' + (stream.url || '')).toLowerCase();
  if (searchString.includes('bluray') || searchString.includes('brrip')) type = 'BluRay';
  else if (searchString.includes('web-dl')) type = 'WEB-DL';
  else if (searchString.includes('webrip')) type = 'WEBRip';
  else if (searchString.includes('hdrip')) type = 'HDRip';
  else if (searchString.includes('dvdrip')) type = 'DVDRip';
  else if (searchString.includes('bdrip')) type = 'BDRip';
  else if (searchString.includes('hdtv')) type = 'HDTV';

  var typeLine = type ? ('📹: ' + type + '\n') : '';
  var sizeLine = size ? ('💾: ' + size + ' | 🚜: moviesda\n') : '';
  var yearStr  = (year && year !== 'N/A') ? (' ' + year) : '';
  var language = detectLanguage(searchString);

  return 'Moviesda (Instant) (' + quality + ')\n' +
    typeLine +
    '📼: ' + title + yearStr + ' ' + quality + '\n' +
    sizeLine +
    '🌐: ' + language;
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
      if (result.title.includes(targetYear.toString())) score += 0.3;
      else if (result.title.includes((targetYear + 1).toString()) ||
               result.title.includes((targetYear - 1).toString())) score += 0.1;
    }
    if (score > bestScore) { bestScore = score; bestMatch = result; }
  }

  if (bestMatch && bestScore > 0.4) {
    console.log('[Moviesda] Best match: "' + bestMatch.title + '" (score: ' + bestScore.toFixed(2) + ')');
    return bestMatch;
  }
  return null;
}

// =============================================================================
// TMDB
// =============================================================================

function getTMDBDetails(tmdbId, mediaType) {
  var type = mediaType === 'movie' ? 'movie' : 'tv';
  var url  = TMDB_BASE_URL + '/' + type + '/' + tmdbId + '?api_key=' + TMDB_API_KEY;
  return fetchWithTimeout(url, {}, 8000)
    .then(function(res) { return res.json(); })
    .then(function(data) {
      var info = {
        title: data.title || data.name || '',
        year:  ((data.release_date || data.first_air_date || '').split('-')[0]) || ''
      };
      console.log('[Moviesda] TMDB Info: "' + info.title + '" (' + (info.year || 'N/A') + ')');
      return info;
    });
}

function searchTMDBByTitle(title, mediaType) {
  var type = mediaType === 'movie' ? 'movie' : 'tv';
  var url  = TMDB_BASE_URL + '/search/' + type + '?api_key=' + TMDB_API_KEY + '&query=' + encodeURIComponent(title);
  console.log('[Moviesda] Searching TMDB for: "' + title + '"');
  return fetchWithTimeout(url, {}, 8000)
    .then(function(res) { return res.json(); })
    .then(function(data) {
      if (data.results && data.results.length > 0) {
        var r = data.results[0];
        var info = {
          title: r.title || r.name || title,
          year:  ((r.release_date || r.first_air_date || '').split('-')[0]) || ''
        };
        console.log('[Moviesda] TMDB result: "' + info.title + '" (' + (info.year || 'N/A') + ')');
        return info;
      }
      return { title: title, year: '' };
    })
    .catch(function(err) {
      console.error('[Moviesda] Error searching TMDB: ' + err.message);
      return { title: title, year: '' };
    });
}

// =============================================================================
// SEARCH — category pages (A-Z index on moviesda19.com)
// =============================================================================

function search(query, year) {
  console.log('[Moviesda] Searching for: "' + query + '" (year: ' + (year || 'any') + ')');
  var results = [];
  var currentYear = new Date().getFullYear();

  // moviesda19.com A-Z index pages
  var letter = normalizeTitle(query).charAt(0);
  var categoriesToCheck = [];

  if (letter) {
    categoriesToCheck.push(MAIN_URL + '/tamil-movies/' + letter + '/');
  }
  if (year) {
    categoriesToCheck.push(MAIN_URL + '/tamil-' + year + '-movies/');
    categoriesToCheck.push(MAIN_URL + '/category/tamil-' + year + '/');
  } else {
    for (var y = currentYear; y >= currentYear - 2; y--) {
      categoriesToCheck.push(MAIN_URL + '/tamil-' + y + '-movies/');
      categoriesToCheck.push(MAIN_URL + '/category/tamil-' + y + '/');
    }
  }

  console.log('[Moviesda] Checking ' + categoriesToCheck.length + ' category pages');

  // Fetch categories one by one, collect results
  function fetchNext(index) {
    if (index >= categoriesToCheck.length) return Promise.resolve(results);
    var categoryUrl = categoriesToCheck[index];

    return fetchWithTimeout(categoryUrl, { headers: HEADERS }, 8000)
      .then(function(res) {
        if (!res.ok) return;
        return res.text().then(function(html) {
          var $ = cheerio.load(html);
          $('a').each(function(i, el) {
            var href = $(el).attr('href') || '';
            var text = $(el).text().trim();
            if (!href || href === '#' || text.length < 3) return;
            if (!href.includes('-tamil-movie') && !href.includes('-movie/')) return;
            if (href.includes('/tamil-movies/') || href.includes('/category/')) return;

            var fullUrl = href.startsWith('http') ? href : (MAIN_URL + href);
            results.push({ title: text, href: fullUrl });
          });
        });
      })
      .catch(function(err) {
        console.error('[Moviesda] Error browsing ' + categoryUrl + ': ' + err.message);
      })
      .then(function() {
        return fetchNext(index + 1);
      });
  }

  return fetchNext(0).then(function() {
    console.log('[Moviesda] Found ' + results.length + ' total movies in categories');
    return results;
  });
}

// =============================================================================
// DIRECT URL FALLBACK — try slug-based URLs
// =============================================================================

function tryDirectUrl(mediaInfo) {
  var slug = slugify(mediaInfo.title);
  var currentYear = new Date().getFullYear();
  var yearsToTry = mediaInfo.year
    ? [mediaInfo.year, currentYear, currentYear - 1]
    : [currentYear, currentYear - 1, currentYear + 1, currentYear - 2, currentYear - 3, currentYear - 4];

  var urlsToTry = [];
  yearsToTry.forEach(function(year) {
    urlsToTry.push(MAIN_URL + '/' + slug + '-' + year + '-tamil-movie/');
    urlsToTry.push(MAIN_URL + '/' + slug + '-' + year + '-hindi-movie/');
    urlsToTry.push(MAIN_URL + '/' + slug + '-' + year + '-telugu-movie/');
    urlsToTry.push(MAIN_URL + '/' + slug + '-' + year + '-tamil-web-series/');
  });
  // Without year
  urlsToTry.push(MAIN_URL + '/' + slug + '-tamil-movie/');

  function tryNext(index) {
    if (index >= urlsToTry.length) return Promise.resolve(null);
    var directUrl = urlsToTry[index];
    console.log('[Moviesda] Trying direct URL: ' + directUrl);

    return fetchWithTimeout(directUrl, { headers: HEADERS }, 5000)
      .then(function(res) {
        if (res.ok) {
          return res.text().then(function(html) {
            if (html.includes('entry-title') || html.includes('movie')) {
              console.log('[Moviesda] ✓ Direct URL found: ' + directUrl);
              return directUrl;
            }
            return tryNext(index + 1);
          });
        }
        return tryNext(index + 1);
      })
      .catch(function() {
        return tryNext(index + 1);
      });
  }

  return tryNext(0);
}

// =============================================================================
// PAGE PARSERS — original working logic from upstream code
// =============================================================================

function parseMoviePage(url) {
  console.log('[Moviesda] Parsing movie page: ' + url);
  return fetchWithTimeout(url, { headers: HEADERS }, 8000)
    .then(function(res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    })
    .then(function(html) {
      var $ = cheerio.load(html);
      var streams = [];

      // ── Step 1: look for "-original-hd" or "-original-movie" link ──
      var originalLink = $(
        'a[href*="-original-hd"], a[href*="-original-movie"], a[href*="original"]'
      ).first();

      if (originalLink.length > 0) {
        var originalUrl = originalLink.attr('href');
        var fullOriginalUrl = originalUrl.startsWith('http')
          ? originalUrl : (MAIN_URL + originalUrl);
        console.log('[Moviesda] Found original page link: ' + fullOriginalUrl);
        return parseOriginalPage(fullOriginalUrl);
      }

      // ── Step 2: look for quality-specific sub-page links ──
      var qualityLinks = [];
      $('a').each(function(i, el) {
        var href = $(el).attr('href') || '';
        var text = $(el).text().trim();
        if (!href || !text.match(/\b(360p|480p|720p|1080p|4K)\b/i)) return;
        var qualityMatch = text.match(/\b(360p|480p|720p|1080p|4K)\b/i);
        var quality  = qualityMatch ? qualityMatch[0] : 'Unknown';
        var fullUrl  = href.startsWith('http') ? href : (MAIN_URL + href);
        qualityLinks.push({ url: fullUrl, quality: quality, text: text });
      });

      if (qualityLinks.length > 0) {
        console.log('[Moviesda] Found ' + qualityLinks.length + ' quality pages');
        return parseQualityPages(qualityLinks, 0, streams);
      }

      // ── Step 3: look for direct download links ──
      $('a').each(function(i, el) {
        var href = $(el).attr('href') || '';
        var text = $(el).text().trim();
        if (!href) return;
        var fullUrl = href.startsWith('http') ? href : (MAIN_URL + href);
        if (href.includes('/download/') || href.includes('gdrive') ||
            href.includes('drive.google') || href.includes('pixeldrain') ||
            href.includes('hubcloud') || text.toLowerCase().includes('download')) {
          streams.push({ url: fullUrl, quality: detectQuality(text), type: 'download', text: text });
        }
      });

      console.log('[Moviesda] Movie page links found: ' + streams.length);
      return streams;
    })
    .catch(function(err) {
      console.error('[Moviesda] Movie page parse error: ' + err.message);
      return [];
    });
}

function parseQualityPages(qualityLinks, index, streams) {
  if (index >= qualityLinks.length) return Promise.resolve(streams);
  var ql = qualityLinks[index];
  return parseQualityPage(ql.url, ql.quality)
    .then(function(found) {
      found.forEach(function(s) {
        if (!s.text) s.text = ql.text || '';
        streams.push(s);
      });
      return parseQualityPages(qualityLinks, index + 1, streams);
    });
}

function parseOriginalPage(url) {
  console.log('[Moviesda] Parsing original page: ' + url);
  return fetchWithTimeout(url, { headers: HEADERS }, 8000)
    .then(function(res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    })
    .then(function(html) {
      var $ = cheerio.load(html);
      var qualityLinks = [];

      $('a').each(function(i, el) {
        var href = $(el).attr('href') || '';
        var text = $(el).text().trim();
        if (!href || !text.match(/\b(360p|480p|720p|1080p|4K)\b/i)) return;
        var qualityMatch = text.match(/\b(360p|480p|720p|1080p|4K)\b/i);
        var quality = qualityMatch ? qualityMatch[0] : 'Unknown';
        var fullUrl = href.startsWith('http') ? href : (MAIN_URL + href);
        qualityLinks.push({ url: fullUrl, quality: quality, text: text });
      });

      console.log('[Moviesda] Found ' + qualityLinks.length + ' quality pages on original page');
      return parseQualityPages(qualityLinks, 0, []);
    })
    .catch(function(err) {
      console.error('[Moviesda] Original page parse error: ' + err.message);
      return [];
    });
}

function parseQualityPage(url, quality) {
  console.log('[Moviesda] Parsing quality page (' + quality + '): ' + url);
  return fetchWithTimeout(url, { headers: HEADERS }, 8000)
    .then(function(res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    })
    .then(function(html) {
      var $ = cheerio.load(html);
      var streams = [];

      $('a').each(function(i, el) {
        var href = $(el).attr('href') || '';
        var text = $(el).text().trim();
        if (!href) return;
        var fullUrl = href.startsWith('http') ? href : (MAIN_URL + href);
        if (href.includes('/download/') || href.includes('moviespage') ||
            href.includes('hubdrive') || href.includes('gdrive') ||
            href.includes('pixeldrain') || href.includes('hubcloud') ||
            href.includes('fastdl') ||
            text.toLowerCase().includes('download now') ||
            text.toLowerCase().includes('fast download')) {
          streams.push({ url: fullUrl, quality: quality, type: 'download', text: text });
        }
      });

      console.log('[Moviesda] Found ' + streams.length + ' download links for ' + quality);
      return streams;
    })
    .catch(function(err) {
      console.error('[Moviesda] Quality page parse error (' + quality + '): ' + err.message);
      return [];
    });
}

// =============================================================================
// EXTRACTORS — final stream URL from download pages
// =============================================================================

function extractFromOnestream(embedUrl) {
  console.log('[Moviesda] Extracting from onestream.today: ' + embedUrl);
  return fetchWithTimeout(embedUrl, {
    headers: Object.assign({}, HEADERS, { Referer: MAIN_URL })
  }, 8000)
    .then(function(res) { return res.text(); })
    .then(function(html) {
      var $ = cheerio.load(html);

      // Try <video><source> tags first
      var src = null;
      $('video source').each(function(i, el) {
        if (!src) src = $(el).attr('src');
      });
      if (src) {
        console.log('[Moviesda] Found direct URL from onestream: ' + src);
        return src;
      }

      // Try m3u8
      var m3u8 = html.match(/https?:\/\/[^\s"']+\.m3u8[^\s"']*/i);
      if (m3u8) { console.log('[Moviesda] Found m3u8: ' + m3u8[0]); return m3u8[0]; }

      // Try mp4
      var mp4 = html.match(/https?:\/\/[^\s"']+\.mp4[^\s"']*/i);
      if (mp4) { console.log('[Moviesda] Found mp4: ' + mp4[0]); return mp4[0]; }

      console.log('[Moviesda] No direct URL found in onestream page');
      return null;
    })
    .catch(function(err) {
      console.error('[Moviesda] Onestream extraction error: ' + err.message);
      return null;
    });
}

function extractFromGenericEmbed(embedUrl, hostName) {
  console.log('[Moviesda] Generic embed extract: ' + hostName);
  var embedBase;
  try { embedBase = new URL(embedUrl).origin; } catch(e) { embedBase = ''; }

  return fetchWithTimeout(embedUrl, {
    headers: Object.assign({}, HEADERS, { Referer: MAIN_URL })
  }, 5000)
    .then(function(res) { return res.text(); })
    .then(function(html) {
      // Unpack obfuscated JS
      var unpacked = html;
      var packerMatch = html.match(/eval\(function\(p,a,c,k,e,d\)\{[\s\S]*?\}\s*\(([\s\S]*?)\)\s*\)/);
      if (packerMatch) {
        var rawArgs = packerMatch[1].trim();
        var pMatch  = rawArgs.match(/^'(.*)',\s*(\d+),\s*(\d+),\s*'(.*?)'\.split\(/s);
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
      patterns.forEach(function(pattern) {
        var matches = unpacked.match(pattern) || [];
        matches.forEach(function(match) {
          var videoUrl = match;
          var kvMatch = match.match(/["']:[ ]*["']([^"']+)["']/);
          if (kvMatch) videoUrl = kvMatch[1];
          else {
            var qm = match.match(/["']([^"']+)["']/);
            if (qm) videoUrl = qm[1];
          }
          var absMatch = videoUrl.match(/https?:\/\/[^\s"']+/);
          if (absMatch) videoUrl = absMatch[0];
          videoUrl = videoUrl.replace(/[\\"'\)\]]+$/, '');
          if (!videoUrl || videoUrl.length < 5) return;
          if (videoUrl.includes('google.com') || videoUrl.includes('youtube.com')) return;
          if (videoUrl.startsWith('/') && !videoUrl.startsWith('//')) videoUrl = embedBase + videoUrl;
          found.push(videoUrl);
        });
      });

      if (found.length > 0) {
        found.sort(function(a, b) {
          var aM3 = a.toLowerCase().includes('.m3u8');
          var bM3 = b.toLowerCase().includes('.m3u8');
          if (aM3 !== bM3) return bM3 ? 1 : -1;
          return a.length - b.length;
        });
        console.log('[Moviesda] Found URL from ' + hostName + ': ' + found[0]);
        return found[0];
      }
      return null;
    })
    .catch(function(err) {
      console.error('[Moviesda] Generic embed error (' + hostName + '): ' + err.message);
      return null;
    });
}

function extractDirectStream(embedUrl) {
  var hostname = '';
  try { hostname = new URL(embedUrl).hostname.toLowerCase(); } catch(e) {}
  if (hostname.includes('onestream.today')) return extractFromOnestream(embedUrl);
  return extractFromGenericEmbed(embedUrl, hostname);
}

function extractFinalDownloadUrl(downloadPageUrl) {
  console.log('[Moviesda] Extracting final URL from: ' + downloadPageUrl);
  return fetchWithTimeout(downloadPageUrl, { headers: HEADERS }, 8000)
    .then(function(res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    })
    .then(function(html) {
      var $ = cheerio.load(html);
      var downloadLinks = [];

      $('a').each(function(i, el) {
        var href = $(el).attr('href') || '';
        var text = $(el).text().trim().toLowerCase();
        if (!href || href.includes('moviesda19.com') ||
            href.includes('/tamil-movies/') || href.startsWith('#')) return;
        if (text.includes('download') || text.includes('server') ||
            text.includes('fast') || text.includes('direct')) {
          var fullUrl = href.startsWith('http') ? href : ('https:' + href);
          downloadLinks.push(fullUrl);
        }
      });

      if (downloadLinks.length > 0) {
        var downloadUrl = downloadLinks[0];
        console.log('[Moviesda] Found download URL: ' + downloadUrl);

        // Convert moviespage.xyz → onestream
        if (downloadUrl.includes('download.moviespage.xyz/download/file/')) {
          var fileIdMatch = downloadUrl.match(/\/file\/(\d+)/);
          if (fileIdMatch) {
            var streamUrl = 'https://play.onestream.today/stream/page/' + fileIdMatch[1];
            console.log('[Moviesda] Converted to onestream URL: ' + streamUrl);
            return { url: streamUrl, needsExtraction: true };
          }
        }
        return { url: downloadUrl, needsExtraction: false };
      }

      console.log('[Moviesda] No final download URL found on page');
      return null;
    })
    .catch(function(err) {
      console.error('[Moviesda] extractFinalDownloadUrl error: ' + err.message);
      return null;
    });
}

// =============================================================================
// PROCESS STREAMS — resolve download pages → final playable URLs
// =============================================================================

function processOneStream(stream, mediaInfo) {
  if (stream.type === 'download') {
    return extractFinalDownloadUrl(stream.url)
      .then(function(result) {
        if (!result) return null;
        if (result.needsExtraction) {
          return extractFromOnestream(result.url).then(function(finalUrl) {
            if (!finalUrl) return null;
            return buildStream(finalUrl, stream, mediaInfo);
          });
        }
        return buildStream(result.url, stream, mediaInfo);
      })
      .catch(function(err) {
        console.error('[Moviesda] Stream process error: ' + err.message);
        return null;
      });
  }

  if (stream.type === 'embed') {
    return extractDirectStream(stream.url)
      .then(function(finalUrl) {
        if (!finalUrl) return null;
        return buildStream(finalUrl, stream, mediaInfo);
      })
      .catch(function() { return null; });
  }

  return Promise.resolve(null);
}

function buildStream(url, stream, mediaInfo) {
  return {
    name:    'Moviesda',
    title:   formatStreamTitle(mediaInfo, stream),
    url:     url,
    quality: stream.quality || 'HD',
    headers: {
      Referer:      MAIN_URL,
      'User-Agent': HEADERS['User-Agent']
    }
  };
}

function processStreams(rawStreams, mediaInfo) {
  var limited = rawStreams.slice(0, 5);
  if (rawStreams.length > 5) {
    console.log('[Moviesda] Limiting to first 5 of ' + rawStreams.length + ' streams');
  }

  // Process sequentially to avoid hammering the server
  var results = [];
  function processNext(index) {
    if (index >= limited.length) return Promise.resolve(results);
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
  console.log('[Moviesda] Processing ' + mediaType + ' ' + tmdbId);

  // Step 1: resolve media info from TMDB
  var mediaInfoPromise;
  var isNumericId = /^\d+$/.test(tmdbId);

  if (isNumericId) {
    mediaInfoPromise = getTMDBDetails(tmdbId, mediaType)
      .catch(function(err) {
        console.log('[Moviesda] TMDB fetch failed: ' + err.message + ', using ID as query');
        return { title: tmdbId, year: '' };
      });
  } else {
    console.log('[Moviesda] Using "' + tmdbId + '" as search query');
    mediaInfoPromise = searchTMDBByTitle(tmdbId, mediaType);
  }

  return mediaInfoPromise.then(function(mediaInfo) {
    console.log('[Moviesda] Looking for: "' + mediaInfo.title + '" (' + (mediaInfo.year || 'N/A') + ')');

    // Step 2: search category pages
    return search(mediaInfo.title, mediaInfo.year).then(function(searchResults) {
      var bestMatch = findBestTitleMatch(mediaInfo, searchResults);

      if (bestMatch) {
        // Found a match in category pages
        console.log('[Moviesda] Processing match: ' + bestMatch.title);
        return parseMoviePage(bestMatch.href).then(function(rawStreams) {
          if (rawStreams.length === 0) return tryDirectUrlFallback(mediaInfo);
          return processStreams(rawStreams, mediaInfo);
        });
      }

      // Step 3: no category match → try direct URL construction
      return tryDirectUrlFallback(mediaInfo);
    });
  })
  .then(function(streams) {
    console.log('[Moviesda] Successfully extracted ' + streams.length + ' streams');
    return streams;
  })
  .catch(function(err) {
    console.error('[Moviesda] getStreams failed: ' + err.message);
    return [];
  });
}

function tryDirectUrlFallback(mediaInfo) {
  console.log('[Moviesda] No category match found, trying direct URLs...');
  return tryDirectUrl(mediaInfo).then(function(directUrl) {
    if (!directUrl) {
      console.warn('[Moviesda] No results found via category search or direct URL');
      return [];
    }
    return parseMoviePage(directUrl).then(function(rawStreams) {
      if (rawStreams.length === 0) return [];
      return processStreams(rawStreams, mediaInfo);
    });
  });
}

// =============================================================================
// EXPORT
// =============================================================================

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { getStreams: getStreams };
} else {
  global.getStreams = getStreams;
}