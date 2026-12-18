// Vídeos pegados como enlace (Instagram, Facebook, Google Drive): localiza el archivo de vídeo original
// para descargarlo y subirlo a la biblioteca de WordPress, en lugar de insertar el recuadro de la red social.

// Qué tipo de enlace es: { kind: 'instagram', code } | { kind: 'facebook', id } | { kind: 'drive', id } | null
function parseVideoLink(url) {
  const u = String(url || '').trim();
  if (!/^https?:\/\/\S+$/i.test(u)) return null;
  let m = /instagram\.com\/(?:[\w.]+\/)?(?:p|reels?|tv)\/([\w-]+)/i.exec(u);
  if (m) return { kind: 'instagram', code: m[1] };
  m = /drive\.google\.com\/(?:file\/d\/|(?:open|uc)\?(?:[^#\s]*&)?id=)([\w-]{10,})/i.exec(u)
    || /drive\.usercontent\.google\.com\/[^\s]*[?&]id=([\w-]{10,})/i.exec(u);
  if (m) return { kind: 'drive', id: m[1] };
  if (/(?:facebook\.com|fb\.watch)\//i.test(u)) {
    m = /\/videos\/(?:[^/?#]+\/)?(\d{6,})/.exec(u) || /[?&]v=(\d{6,})/.exec(u) || /\/reel\/(\d{6,})/.exec(u);
    return { kind: 'facebook', id: m ? m[1] : '' };
  }
  return null;
}

// Código corto de un enlace de Instagram («/reel/ABC/» → «ABC»)
const igCode = (permalink) => (/instagram\.com\/(?:[\w.]+\/)?(?:p|reels?|tv)\/([\w-]+)/i.exec(String(permalink || '')) || [])[1] || '';

// Busca la publicación en las cuentas de Instagram conectadas (de 100 en 100, hasta maxPages páginas por cuenta).
// Devuelve { videoUrl, thumb, permalink } del primer vídeo de la publicación, o null si no está o no tiene vídeo.
async function findInstagramVideo(code, { accounts = [], graph, fetchFn = fetch, maxPages = 15 } = {}) {
  if (!code) return null;
  for (const acc of accounts) {
    if (!acc.igId || !acc.pageToken) continue;
    let after = null;
    for (let page = 0; page < maxPages; page++) {
      const r = await fetchFn(`${graph}/${acc.igId}/media?` + new URLSearchParams({
        fields: 'id,media_type,media_url,thumbnail_url,permalink,children{media_type,media_url,thumbnail_url}',
        limit: '100', access_token: acc.pageToken, ...(after ? { after } : {}),
      }));
      const j = await r.json();
      if (j.error) throw new Error(`Meta: ${j.error.message}`);
      const hit = (j.data || []).find((m) => igCode(m.permalink) === code);
      if (hit) {
        const items = hit.media_type === 'CAROUSEL_ALBUM' ? hit.children?.data || [] : [hit];
        const v = items.find((x) => x.media_type === 'VIDEO' && x.media_url);
        return v ? { videoUrl: v.media_url, thumb: v.thumbnail_url || hit.thumbnail_url || '', permalink: hit.permalink } : null;
      }
      after = j.paging?.next ? j.paging.cursors?.after : null;
      if (!after) break;
    }
  }
  return null;
}

// Descarga directa de un archivo público de Google Drive (sin la página de «no se puede analizar en busca de virus»)
const driveDownloadUrl = (id) => `https://drive.usercontent.google.com/download?${new URLSearchParams({ id, export: 'download', confirm: 't' })}`;

module.exports = { parseVideoLink, igCode, findInstagramVideo, driveDownloadUrl };
