import { inferIntakeFromWebsiteHtml } from '../intake';

const TVP = `<html><head>
<title>Trang chủ - TVP Food - Công ty sản xuất và cung cấp nhân bánh mì</title>
<meta property="og:site_name" content="TVP Food - Công ty sản xuất và cung cấp nhân bánh mì -" />
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","name":"Home"}]},{"@type":"Organization","name":"TVP Food - Công ty sản xuất và cung cấp nhân bánh mì","url":"https://tvpfood.com/"}]}</script>
</head><body>Skip to content Trang chủ Sản Phẩm BÁNH MÌ QUE NHÂN BÁNH MÌ Giới Thiệu Tin Tức Liên Hệ</body></html>`;

describe('inferIntakeFromWebsiteHtml name and products', () => {
  it('takes the brand from JSON-LD and never products from navigation text', () => {
    const { profile, facts } = inferIntakeFromWebsiteHtml('tvpfood.com', TVP);
    expect(profile.name).toBe('TVP Food');
    expect(facts.name.value).toBe('TVP Food');
    expect(profile.products).not.toMatch(/skip|content|trang/i);
    expect(profile.products.toLowerCase()).toContain('nhân bánh mì');
    expect(profile.industry).not.toBe('Bán lẻ');
  });

  it('falls back to og:site_name, then to the title without generic segments', () => {
    const og = `<head><title>Home</title><meta property="og:site_name" content="Gạo Ba Lúa"></head>`;
    expect(inferIntakeFromWebsiteHtml('x.vn', og).profile.name).toBe('Gạo Ba Lúa');
    const title = `<head><title>Trang chủ | Cơ khí Minh Phát</title></head>`;
    expect(inferIntakeFromWebsiteHtml('x.vn', title).profile.name).toBe('Cơ khí Minh Phát');
    const home = `<head><title>Welcome</title></head>`;
    expect(inferIntakeFromWebsiteHtml('x.vn', home).profile.name).toBe('x.vn');
  });

  it('does not take the name from an error or placeholder page', () => {
    for (const t of ['This page is currently unavailable', '404 Not Found', 'Just a moment...', 'Account Suspended']) {
      const name = inferIntakeFromWebsiteHtml('nhahang.vn', `<head><title>${t}</title></head>`).profile.name;
      expect(name).toBe('nhahang.vn');
    }
  });
});
