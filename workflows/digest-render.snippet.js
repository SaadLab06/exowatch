// Runs inside the n8n "Render digest HTML" Code node (sandbox: no require).
// Converts the digest markdown into a professional, email-client-safe HTML document.
// Template "B — Corporate": Arial, slate text, single blue accent, table-based layout.
// Inline styles only — email clients strip <style> blocks / external CSS.
const meta = $('Store digest fields').first().json;
const md = (meta.content_md || '').trim();
const period = 'du ' + meta.period_start + ' au ' + meta.period_end;
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ACCENT = '#1d4ed8';
const link = 'color:' + ACCENT + ';text-decoration:none;font-weight:600;';
const strong = 'font-weight:700;color:#0f172a;';
const inl = s => esc(s)
  .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" style="' + link + '">$1</a>')
  .replace(/\*\*([^*]+)\*\*/g, '<strong style="' + strong + '">$1</strong>');
const tk = [];
let list = null;
const flush = () => { if (list) { tk.push({ type: 'ul', items: list }); list = null; } };
for (const raw of md.split(/\r?\n/)) {
  const t = raw.trim();
  if (!t) continue;
  let m;
  if (/^-{3,}$/.test(t)) { flush(); tk.push({ type: 'hr' }); }
  else if (m = t.match(/^#{1,6}\s+(.*)$/)) { flush(); tk.push({ type: 'h', text: m[1] }); }
  else if (m = t.match(/^[-*]\s+(.*)$/)) { (list = list || []).push(m[1]); }
  else if (/^\*\*.+\*\*$/.test(t)) { flush(); tk.push({ type: 'lede', text: t.replace(/^\*\*|\*\*$/g, '') }); }
  else { flush(); tk.push({ type: 'p', text: t }); }
}
flush();
let body = '';
for (const n of tk) {
  if (n.type === 'hr') continue;
  if (n.type === 'lede') body += '<p style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#0f172a;margin:0 0 28px;font-weight:600;">' + inl(n.text) + '</p>';
  else if (n.type === 'h') body += '<p style="font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:' + ACCENT + ';margin:32px 0 14px;">' + esc(n.text) + '</p>';
  else if (n.type === 'p') body += '<p style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.65;color:#475569;margin:0 0 16px;">' + inl(n.text) + '</p>';
  else if (n.type === 'ul') {
    body += '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">';
    for (const it of n.items) body += '<tr><td valign="top" width="18" style="font-family:Arial,sans-serif;font-size:14px;line-height:1.65;color:' + ACCENT + ';padding:0 0 16px;">&#9642;</td><td valign="top" style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.65;color:#334155;padding:0 0 16px;">' + inl(it) + '</td></tr>';
    body += '</table>';
  }
}
const html = '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#f1f5f9;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;"><tr><td align="center" style="padding:32px 16px;"><table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e2e8f0;"><tr><td style="height:4px;background:' + ACCENT + ';font-size:0;line-height:0;">&nbsp;</td></tr><tr><td style="padding:26px 36px;border-bottom:1px solid #e2e8f0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="font-family:Arial,Helvetica,sans-serif;font-size:18px;font-weight:800;color:#0f172a;letter-spacing:0.5px;">ExoWatch</td><td align="right" style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#94a3b8;">Digest hebdomadaire<br>' + esc(period) + '</td></tr></table></td></tr><tr><td style="padding:30px 36px;">' + body + '</td></tr><tr><td style="padding:20px 36px;background:#f8fafc;border-top:1px solid #e2e8f0;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#94a3b8;line-height:1.6;">Brouillon g&eacute;n&eacute;r&eacute; automatiquement par ExoWatch &mdash; &agrave; relire avant publication.</td></tr></table></td></tr></table></body></html>';
return [{ json: { content_html: html, period_start: meta.period_start, period_end: meta.period_end } }];
