// Content script — Raspagem de produtos com detecção automática de valor com cupom

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request?.action === 'scrapePage') {
    const data = scrapeProductDetails();
    sendResponse(data);
    return true;
  }
  return false;
});

function scrapeProductDetails() {
  const url = window.location.href;
  const hostname = window.location.hostname.toLowerCase();

  let platform = 'unknown';
  if (hostname.includes('amazon.')) platform = 'amazon';
  else if (hostname.includes('mercadolivre.')) platform = 'mercadolivre';
  else if (hostname.includes('shopee.')) platform = 'shopee';
  else if (hostname.includes('aliexpress.')) platform = 'aliexpress';
  else if (hostname.includes('shein.')) platform = 'shein';
  else if (
    hostname.includes('magazineluiza.') ||
    hostname.includes('magazinevoce.') ||
    hostname.includes('magalu.me') ||
    hostname.includes('mgl.li')
  ) {
    platform = 'magazineluiza';
  }

  let title = '';
  let price = '';
  let originalPrice = '';
  let priceBeforeCoupon = '';
  let couponApplied = false;
  let couponDiscountLabel = '';
  let couponCode = '';
  let exclusiveCoupon = false;
  let installments = '';
  let shipping = '';
  let images = [];

  // 1. Título base via meta tags
  title = getMetaValue('property="og:title"') || getMetaValue('name="twitter:title"') || document.title || '';
  title = title.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();

  // 2. Lógica específica por plataforma
  if (platform === 'amazon') {
    const titleEl = document.querySelector('#productTitle');
    if (titleEl) {
      title = (titleEl.innerText || titleEl.textContent || '').trim();
    }
    title = title.split('|')[0].replace(/Amazon\.com\.br\s*:/i, '').trim();

    const lowerTitle = title.toLowerCase();
    const isGeneric =
      !title ||
      lowerTitle === 'amazon.com.br' ||
      lowerTitle === 'amazon.com' ||
      lowerTitle === 'amazon' ||
      lowerTitle.includes('robot check') ||
      lowerTitle.includes('security check') ||
      lowerTitle.includes('just a moment');

    if (isGeneric) {
      title = parseAmazonTitleFromUrl(url) || title;
    }

    // Preços
    const promoEl = document.querySelector(
      '.apexPriceToPay .a-offscreen, .priceToPay .a-offscreen, #priceblock_ourprice, #priceblock_dealprice, .a-price:not(.a-text-price) .a-offscreen'
    );
    const origEl = document.querySelector(
      '.basisPrice .a-offscreen, .a-price.a-text-price .a-offscreen, #priceblock_strikePriceString, .priceBlockStrikePriceString'
    );

    if (promoEl) price = cleanPriceString(promoEl.innerText || promoEl.textContent);
    if (origEl) originalPrice = cleanPriceString(origEl.innerText || origEl.textContent);

    // Detectar cupom na Amazon (badge, checkbox ou mensagem promocional)
    const amzCoupon = detectAmazonCoupon(price);
    if (amzCoupon) {
      priceBeforeCoupon = price;
      if (!originalPrice || parseFloat(price) > parseFloat(originalPrice)) {
        originalPrice = price;
      }
      price = amzCoupon.finalPrice;
      couponApplied = true;
      couponDiscountLabel = amzCoupon.label;
      if (amzCoupon.code) couponCode = amzCoupon.code;
      if (amzCoupon.exclusive) exclusiveCoupon = true;
    }

    // Parcelamento e frete Amazon
    const installEl = document.querySelector('#installmentCalculator_feature_div, .best-offer-name');
    if (installEl) {
      const mInst = (installEl.innerText || '').match(/(\d+x\s+de\s+R\$\s*[\d.,]+(?:\s*sem\s*juros)?)/i);
      if (mInst) installments = mInst[1].replace(/\s+/g, ' ').trim();
    }
    const shipEl = document.querySelector('#mir-layout-DELIVERY_BLOCK-slot-PRIMARY_DELIVERY_MESSAGE_LARGE, #deliveryMessageMirId');
    if (shipEl && /frete\s*gr[áa]tis/i.test(shipEl.innerText || '')) {
      shipping = /prime/i.test(shipEl.innerText || '') ? 'Frete Grátis Prime' : 'Frete Grátis';
    }

    // Imagens Amazon
    const landingImage = document.querySelector('#landingImage');
    if (landingImage) {
      const hiRes = landingImage.getAttribute('data-old-hires');
      if (hiRes) images.push(hiRes);
      const src = landingImage.getAttribute('src');
      if (src) images.push(src);

      const dynamicStr = landingImage.getAttribute('data-a-dynamic-image');
      if (dynamicStr) {
        try {
          const parsedObj = JSON.parse(dynamicStr);
          images.push(...Object.keys(parsedObj));
        } catch {
          /* ignora */
        }
      }
    }

    document.querySelectorAll('#altImages img, #imageBlock img').forEach((img) => {
      const src = img.getAttribute('src');
      if (src && !src.includes('play-button') && !src.includes('transparent-pixel')) {
        const cleanSrc = src.replace(/\._AC_[A-Z0-9_-]+_\./i, '.');
        if (!images.includes(cleanSrc) && cleanSrc.startsWith('http')) {
          images.push(cleanSrc);
        }
      }
    });
  } else if (platform === 'mercadolivre') {
    const titleEl = document.querySelector('.ui-pdp-title');
    if (titleEl) title = (titleEl.innerText || titleEl.textContent || '').trim();
    title = title.replace(/\s*\|\s*Mercado\s*Livre.*$/i, '').trim();

    const promoPart = document.querySelector(
      '.ui-pdp-price__second-line .andes-money-amount, .ui-pdp-price__part:not(del .ui-pdp-price__part):not(.ui-pdp-price__original-value .ui-pdp-price__part) .andes-money-amount'
    );
    const origPart = document.querySelector(
      '.ui-pdp-price__original-value .andes-money-amount, del .andes-money-amount, .andes-money-amount--previous'
    );

    if (promoPart) price = parseMLPrice(promoPart);
    if (origPart) originalPrice = parseMLPrice(origPart);

    // Fallback de preço no ML se não achou
    if (!price) {
      const metaPrice = getMetaValue('itemprop="price"');
      if (metaPrice) price = cleanPriceString(metaPrice);
    }

    // Detectar cupom no Mercado Livre ("R$ 695,99 com Cupom", "R$ 50 OFF", "10% OFF", etc.)
    const mlCoupon = detectMercadoLivreCoupon(price);
    if (mlCoupon) {
      priceBeforeCoupon = price;
      if (price && (!originalPrice || parseFloat(price) > parseFloat(originalPrice))) {
        originalPrice = price;
      }
      price = mlCoupon.finalPrice;
      couponApplied = true;
      couponDiscountLabel = mlCoupon.label;
      if (mlCoupon.code) couponCode = mlCoupon.code;
      if (mlCoupon.exclusive) exclusiveCoupon = true;
    }

    // Parcelamento e frete ML
    const mlInstallEl = document.querySelector('#pricing_price_subtitle, .ui-pdp-price__subtitles');
    if (mlInstallEl) {
      const mInst = (mlInstallEl.innerText || '').match(/(\d+x\s+R\$\s*[\d.,]+(?:\s*sem\s*juros)?)/i);
      if (mInst) installments = mInst[1].replace(/\s+/g, ' ').trim();
    }
    const mlShipEl = document.querySelector('.ui-pdp-media__title, .ui-pdp-color--GREEN');
    if (mlShipEl && /frete\s*gr[áa]tis|chegar[áa]\s*gr[áa]tis/i.test(mlShipEl.innerText || '')) {
      shipping = 'Frete Grátis';
    }

    // Imagens ML
    document.querySelectorAll('img.ui-pdp-gallery__figure__image, .ui-pdp-gallery__figure img, img.ui-pdp-image').forEach((img) => {
      const zoom = img.getAttribute('data-zoom');
      const src = img.getAttribute('src') || img.getAttribute('data-src');
      const cleanMLUrl = (u) => (u ? u.replace(/-[A-Z]\.(jpg|jpeg|png|webp|gif)$/i, '-O.$1') : '');

      if (zoom) {
        const cleanZoom = cleanMLUrl(zoom);
        if (cleanZoom && !images.includes(cleanZoom)) images.push(cleanZoom);
      }
      if (src && !src.startsWith('data:')) {
        const cleanSrc = cleanMLUrl(src);
        if (cleanSrc && !images.includes(cleanSrc)) images.push(cleanSrc);
      }
    });
  } else if (platform === 'shopee') {
    let shopeeTitle = '';
    const titleSelectors = [
      'h1',
      '[itemprop="name"]',
      '[data-testid="product-title"]',
      '._44qN7Y',
      '.ANM114',
      '.V37482',
      '[class*="product-title"]',
      '[class*="product_title"]',
      'div[class*="product-briefing"] span'
    ];
    for (const selector of titleSelectors) {
      const el = document.querySelector(selector);
      if (el) {
        const text = (el.innerText || el.textContent || '').trim();
        if (text && text.length > 5 && !text.toLowerCase().includes('shopee brasil') && text !== 'Shopee') {
          shopeeTitle = text;
          break;
        }
      }
    }

    if (!shopeeTitle) {
      shopeeTitle = parseShopeeTitleFromUrl(url);
    }

    if (!shopeeTitle) {
      const candidate = getMetaValue('property="og:title"') || getMetaValue('name="twitter:title"') || '';
      if (candidate && !candidate.toLowerCase().includes('shopee brasil | ofertas') && candidate !== 'Shopee') {
        shopeeTitle = candidate;
      }
    }

    if (shopeeTitle) {
      title = shopeeTitle
        .replace(/\s*\|\s*Shopee\s*(Brasil)?/gi, '')
        .replace(/\s*-\s*Shopee\s*(Brasil)?/gi, '')
        .trim();
    }

    const jsonLdData = getJsonLdProductData();
    if (jsonLdData) {
      if (jsonLdData.name && jsonLdData.name.length > 3 && !jsonLdData.name.toLowerCase().includes('shopee brasil')) {
        title = jsonLdData.name;
      }
      if (jsonLdData.price) price = cleanPriceString(jsonLdData.price);
      if (jsonLdData.image && !images.includes(jsonLdData.image)) images.push(jsonLdData.image);
    }

    if (!price) {
      const metaPrice = getMetaValue('property="product:price:amount"');
      if (metaPrice) {
        price = cleanPriceString(metaPrice);
      } else {
        const priceEl = document.querySelector('.text-brand, [class*="text-brand"], .pqTW34, ._3e_Fd0, .G2u6vl');
        if (priceEl) price = cleanPriceString(priceEl.innerText || priceEl.textContent);
      }
    }

    const origPriceEl = document.querySelector('.line-through, [class*="line-through"], .wtg57L, ._3_Gd0, .original-price');
    if (origPriceEl) originalPrice = cleanPriceString(origPriceEl.innerText || origPriceEl.textContent);

    // Detectar cupom/voucher da Shopee
    const shopeeCoupon = detectGenericStoreCoupon(
      price,
      ['[class*="voucher"]', '[class*="coupon"]', '.product-voucher', '.voucher-ticket', '[data-testid*="voucher"]']
    );
    if (shopeeCoupon) {
      priceBeforeCoupon = price;
      if (price && (!originalPrice || parseFloat(price) > parseFloat(originalPrice))) {
        originalPrice = price;
      }
      price = shopeeCoupon.finalPrice;
      couponApplied = true;
      couponDiscountLabel = shopeeCoupon.label;
      if (shopeeCoupon.code) couponCode = shopeeCoupon.code;
    }

    const metaImage = getMetaValue('property="og:image"');
    if (metaImage) images.push(metaImage);

    document.querySelectorAll('img').forEach((img) => {
      const src = img.getAttribute('src');
      if (src && (src.includes('susercontent.com') || src.includes('shopee.com'))) {
        const cleanSrc = src.replace(/_tn$/i, '');
        if (!images.includes(cleanSrc)) images.push(cleanSrc);
      }
    });
  } else if (platform === 'aliexpress') {
    const titleEl = document.querySelector('.title--text--1LMByJr, .product-title, h1[data-pl="product-title"]');
    if (titleEl) title = (titleEl.innerText || titleEl.textContent || '').trim();

    const jsonLdData = getJsonLdProductData();
    if (jsonLdData) {
      if (jsonLdData.name) title = jsonLdData.name;
      if (jsonLdData.price) price = cleanPriceString(jsonLdData.price);
      if (jsonLdData.image && !images.includes(jsonLdData.image)) images.push(jsonLdData.image);
    }

    if (!price) {
      const metaPrice = getMetaValue('property="product:price:amount"');
      if (metaPrice) {
        price = cleanPriceString(metaPrice);
      } else {
        const priceEl = document.querySelector('.price--currentPriceText--2_Dn45D, .product-price-value, [class*="currentPriceText"]');
        if (priceEl) price = cleanPriceString(priceEl.innerText || priceEl.textContent);
      }
    }

    const origPriceEl = document.querySelector('.price--originalText--2_Dn45D, .product-price-del, [class*="originalText"]');
    if (origPriceEl) originalPrice = cleanPriceString(origPriceEl.innerText || origPriceEl.textContent);

    const aliCoupon = detectGenericStoreCoupon(price, ['[class*="coupon"]', '[class*="promo"]', '[class*="voucher"]']);
    if (aliCoupon) {
      priceBeforeCoupon = price;
      if (price && (!originalPrice || parseFloat(price) > parseFloat(originalPrice))) {
        originalPrice = price;
      }
      price = aliCoupon.finalPrice;
      couponApplied = true;
      couponDiscountLabel = aliCoupon.label;
      if (aliCoupon.code) couponCode = aliCoupon.code;
    }

    const metaImage = getMetaValue('property="og:image"');
    if (metaImage) images.push(metaImage);

    document.querySelectorAll('img.magnifier-image, .image-view img, .images-view-item img').forEach((img) => {
      const src = img.getAttribute('src');
      if (src) {
        const cleanSrc = src.startsWith('//') ? 'https:' + src : src;
        const cleanResSrc = cleanSrc.replace(/_\d+x\d+q?\d*\.[a-z]+$/i, '');
        if (!images.includes(cleanResSrc)) images.push(cleanResSrc);
      }
    });
  } else if (platform === 'shein') {
    const titleEl = document.querySelector('.goods-detail-name, .product-intro__title-text, h1');
    if (titleEl) {
      title = (titleEl.innerText || titleEl.textContent || '').trim();
    } else if (title && title.includes('SHEIN')) {
      title = title.replace(' | SHEIN Brasil', '').replace(' | SHEIN', '').trim();
    }

    const promoEl = document.querySelector('.goods-price-amount, .product-intro__head-mainprice, .goods-price-now');
    const origEl = document.querySelector('.goods-price-origin, .product-intro__head-delprice, .del-price');

    if (promoEl) price = cleanPriceString(promoEl.innerText || promoEl.textContent);
    if (origEl) originalPrice = cleanPriceString(origEl.innerText || origEl.textContent);

    const sheinCoupon = detectGenericStoreCoupon(price, ['[class*="coupon"]', '[class*="discount-tag"]']);
    if (sheinCoupon) {
      priceBeforeCoupon = price;
      if (price && (!originalPrice || parseFloat(price) > parseFloat(originalPrice))) {
        originalPrice = price;
      }
      price = sheinCoupon.finalPrice;
      couponApplied = true;
      couponDiscountLabel = sheinCoupon.label;
      if (sheinCoupon.code) couponCode = sheinCoupon.code;
    }

    const metaImage = getMetaValue('property="og:image"');
    if (metaImage) images.push(metaImage);

    document.querySelectorAll('.goods-detail-main-img img, .product-intro__main-img img, img.j-ver-image').forEach((img) => {
      const src = img.getAttribute('src') || img.getAttribute('data-src');
      if (src) {
        const cleanSrc = src.startsWith('//') ? 'https:' + src : src;
        if (!images.includes(cleanSrc)) images.push(cleanSrc);
      }
    });
  } else if (platform === 'magazineluiza') {
    const titleEl = document.querySelector('[data-testid="heading-product-title"], h1[class*="Title"], h1[class*="ProductTitle"], h1');
    if (titleEl) {
      title = (titleEl.innerText || titleEl.textContent || '').trim();
    } else if (title && title.includes('Magazine Luiza')) {
      title = title
        .replace(' no Magazine Luiza', '')
        .replace(' | Magazine Luiza', '')
        .replace(' - Magazine Luiza', '')
        .trim();
    }

    const promoEl = document.querySelector('[data-testid="price-value"], [class*="PriceValue"]');
    const origEl = document.querySelector('[data-testid="price-original"], [class*="PriceOriginal"], del, s');

    if (promoEl) price = cleanPriceString(promoEl.innerText || promoEl.textContent);
    if (origEl) originalPrice = cleanPriceString(origEl.innerText || origEl.textContent);

    const magaluCoupon = detectGenericStoreCoupon(price, ['[data-testid*="coupon"]', '[class*="Coupon"]', '[class*="coupon"]']);
    if (magaluCoupon) {
      priceBeforeCoupon = price;
      if (price && (!originalPrice || parseFloat(price) > parseFloat(originalPrice))) {
        originalPrice = price;
      }
      price = magaluCoupon.finalPrice;
      couponApplied = true;
      couponDiscountLabel = magaluCoupon.label;
      if (magaluCoupon.code) couponCode = magaluCoupon.code;
    }

    const metaImage = getMetaValue('property="og:image"');
    if (metaImage) images.push(metaImage);

    document.querySelectorAll('img[data-testid="image-gallery-item"], img[class*="image-gallery"], img[class*="ProductImage"]').forEach((img) => {
      const src = img.getAttribute('src') || img.getAttribute('data-src');
      if (src && !images.includes(src)) images.push(src);
    });
  }

  // Fallback geral de preço por Text Scanning
  if (!price) {
    const scanned = findPricesByTextScanning();
    if (scanned.price) {
      price = scanned.price;
      if (scanned.originalPrice && !originalPrice) {
        originalPrice = scanned.originalPrice;
      }
    }
  }

  // Fallback geral de imagem
  if (images.length === 0) {
    const metaImage = getMetaValue('property="og:image"') || getMetaValue('name="twitter:image"');
    if (metaImage) images.push(metaImage);
  }

  // Deduplica e limpa URLs de imagem
  images = images
    .map((img) => (img.startsWith('//') ? 'https:' + img : img))
    .filter((img, index, self) => img && img.startsWith('http') && self.indexOf(img) === index);

  return {
    platform,
    title,
    price: price || '',
    originalPrice: originalPrice || '',
    priceBeforeCoupon: priceBeforeCoupon || '',
    couponApplied,
    couponDiscountLabel,
    couponCode,
    exclusiveCoupon,
    installments,
    shipping,
    image: images[0] || '',
    images,
    url: url.split('?')[0],
    success: title !== ''
  };
}

// ==========================================
// DETECÇÃO DE CUPOM & VALOR COM CUPOM
// ==========================================

function extractCouponCodeFromText(text) {
  if (!text) return '';
  const m = text.match(/(?:c[oó]digo|cupom|use)\s*[:\-]?\s*([A-Z0-9_-]{4,20})\b/);
  if (!m) return '';
  const cand = m[1].toUpperCase();
  const ignore = new Set(['CUPOM', 'DESCONTO', 'APLICAR', 'PRIME', 'MELI', 'GRATIS', 'OFF', 'LOJA', 'SITE', 'APP']);
  if (ignore.has(cand)) return '';
  if (/\d/.test(cand) || cand.length >= 5) return cand;
  return '';
}

function detectAmazonCoupon(currentPriceStr) {
  const promoFloat = parseFloat(currentPriceStr);
  if (isNaN(promoFloat) || promoFloat <= 0) return null;

  const selectors = [
    '.couponBadge',
    '#applicable_coupon_message',
    '.applicable-coupon-label',
    'span.promoPriceBlockMessage',
    '.coupon-badge-container',
    '[id*="couponText"]',
    '[data-csa-c-slot-id*="coupon"]',
    '#vpcButton'
  ];

  const texts = [];
  for (const sel of selectors) {
    document.querySelectorAll(sel).forEach((el) => {
      const t = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      if (t && t.length <= 220) texts.push(t);
    });
  }

  for (const text of texts) {
    if (!/cupom|coupon|desconto|off|economize/i.test(text)) continue;

    const exclusive = /prime|assinante/i.test(text);
    const code = extractCouponCodeFromText(text);

    // Ex: "Aplicar cupom de 15%" ou "10% de desconto"
    const pctMatch = text.match(/(\d{1,2})\s*%/);
    if (pctMatch) {
      const pct = parseFloat(pctMatch[1]);
      if (pct > 0 && pct < 95) {
        const finalVal = promoFloat * (1 - pct / 100);
        if (finalVal >= 1 && finalVal < promoFloat) {
          return {
            finalPrice: finalVal.toFixed(2),
            label: `Cupom ${pct}% OFF (-R$ ${(promoFloat - finalVal).toFixed(2).replace('.', ',')})`,
            code,
            exclusive
          };
        }
      }
    }

    // Ex: "Aplicar cupom de R$ 50,00"
    const valMatch = text.match(/R\$\s*([\d.,]+)/i);
    if (valMatch) {
      const val = parseFloat(cleanPriceString(valMatch[1]));
      if (!isNaN(val) && val > 0 && val < promoFloat) {
        const finalVal = promoFloat - val;
        if (finalVal >= 1) {
          return {
            finalPrice: finalVal.toFixed(2),
            label: `Cupom R$ ${val.toFixed(2).replace('.', ',')} OFF`,
            code,
            exclusive
          };
        }
      }
    }
  }

  return null;
}

function detectMercadoLivreCoupon(currentPriceStr) {
  const selectors = [
    '.ui-vpp-coupons__pills-container',
    '.ui-vpp-coupons__pill',
    '.ui-pdp-promotions-pill-label',
    '.ui-vpp-coupons-badge',
    '[class*="coupons__pills-container"]',
    '[class*="coupons-badge"]',
    '[class*="vpp-coupons"]'
  ];

  const texts = [];
  for (const sel of selectors) {
    document.querySelectorAll(sel).forEach((el) => {
      const t = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      if (t && t.length <= 260) texts.push(t);
    });
  }

  const promoFloat = parseFloat(currentPriceStr) || 0;

  for (const text of texts) {
    const exclusive = /meli\+|assinante/i.test(text);
    const code = extractCouponCodeFromText(text);

    // 1. Preço final explícito com cupom: "R$ 695,99 com Cupom"
    const finalPriceMatch = text.match(/R\$\s*([\d.,]+)\s*com\s*cupo/i);
    if (finalPriceMatch) {
      const parsed = parseFloat(cleanPriceString(finalPriceMatch[1]));
      if (!isNaN(parsed) && parsed >= 1 && (promoFloat === 0 || parsed < promoFloat)) {
        const diff = promoFloat > parsed ? ` (-R$ ${(promoFloat - parsed).toFixed(2).replace('.', ',')})` : '';
        return {
          finalPrice: parsed.toFixed(2),
          label: `Preço com cupom ML${diff}`,
          code,
          exclusive
        };
      }
    }

    // 2. Desconto em reais: "R$ 50 OFF" ou "Cupom de R$ 30"
    if (promoFloat > 0) {
      const valMatch = text.match(/R\$\s*([\d.,]+)\s*(?:OFF|de\s*desconto)/i);
      if (valMatch) {
        const val = parseFloat(cleanPriceString(valMatch[1]));
        if (!isNaN(val) && val > 0 && val < promoFloat) {
          const finalVal = promoFloat - val;
          if (finalVal >= 1) {
            return {
              finalPrice: finalVal.toFixed(2),
              label: `Cupom R$ ${val.toFixed(2).replace('.', ',')} OFF`,
              code,
              exclusive
            };
          }
        }
      }

      // 3. Desconto percentual: "10% OFF" ou "15% com cupom"
      const pctMatch = text.match(/(\d{1,2})\s*%\s*(?:OFF|com\s*cupo|de\s*desconto)/i);
      if (pctMatch) {
        const pct = parseFloat(pctMatch[1]);
        if (pct > 0 && pct < 95) {
          const finalVal = promoFloat * (1 - pct / 100);
          if (finalVal >= 1 && finalVal < promoFloat) {
            return {
              finalPrice: finalVal.toFixed(2),
              label: `Cupom ${pct}% OFF (-R$ ${(promoFloat - finalVal).toFixed(2).replace('.', ',')})`,
              code,
              exclusive
            };
          }
        }
      }
    }
  }

  return null;
}

function detectGenericStoreCoupon(currentPriceStr, selectors) {
  const promoFloat = parseFloat(currentPriceStr);
  if (isNaN(promoFloat) || promoFloat <= 0) return null;

  let best = null;

  for (const sel of selectors) {
    document.querySelectorAll(sel).forEach((el) => {
      const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text || text.length > 160) return;

      // Verifica se exige compra mínima (ex: "mín. R$ 200" ou "acima de R$ 150")
      const minMatch = text.match(/(?:m[íi]n\.?|acima\s+de|compras?\s+de)\s*R\$\s*([\d.,]+)/i);
      if (minMatch) {
        const minVal = parseFloat(cleanPriceString(minMatch[1]));
        if (!isNaN(minVal) && promoFloat < minVal) return;
      }

      const code = extractCouponCodeFromText(text);

      // Valor explícito com cupom
      const directMatch = text.match(/R\$\s*([\d.,]+)\s*com\s*cupo/i);
      if (directMatch) {
        const parsed = parseFloat(cleanPriceString(directMatch[1]));
        if (!isNaN(parsed) && parsed >= 1 && parsed < promoFloat) {
          if (!best || parsed < parseFloat(best.finalPrice)) {
            best = {
              finalPrice: parsed.toFixed(2),
              label: 'Preço com cupom',
              code
            };
          }
        }
        return;
      }

      // Desconto fixo em reais
      const valMatch = text.match(/R\$\s*([\d.,]+)\s*(?:OFF|de\s*desconto)/i);
      if (valMatch) {
        const val = parseFloat(cleanPriceString(valMatch[1]));
        if (!isNaN(val) && val > 0 && val < promoFloat) {
          const finalVal = promoFloat - val;
          if (finalVal >= 1 && (!best || finalVal < parseFloat(best.finalPrice))) {
            best = {
              finalPrice: finalVal.toFixed(2),
              label: `Cupom R$ ${val.toFixed(2).replace('.', ',')} OFF`,
              code
            };
          }
        }
        return;
      }

      // Desconto percentual
      const pctMatch = text.match(/(\d{1,2})\s*%\s*(?:OFF|de\s*desconto)/i);
      if (pctMatch) {
        const pct = parseFloat(pctMatch[1]);
        if (pct > 0 && pct < 90) {
          const finalVal = promoFloat * (1 - pct / 100);
          if (finalVal >= 1 && finalVal < promoFloat && (!best || finalVal < parseFloat(best.finalPrice))) {
            best = {
              finalPrice: finalVal.toFixed(2),
              label: `Cupom ${pct}% OFF`,
              code
            };
          }
        }
      }
    });
  }

  return best;
}

// ==========================================
// HELPERS
// ==========================================

function getMetaValue(selector) {
  const meta = document.querySelector(`meta[${selector}]`);
  return meta ? meta.getAttribute('content') : null;
}

function cleanPriceString(val) {
  if (!val) return '';
  let cleaned = String(val).replace(/[^\d.,]/g, '').trim();
  if (!cleaned) return '';
  if (/,\d{1,2}$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(?:\.\d{3})+$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '');
  } else if (cleaned.includes(',') && !cleaned.includes('.')) {
    cleaned = cleaned.replace(',', '.');
  } else if (cleaned.includes('.') && cleaned.includes(',')) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  }
  const floatVal = parseFloat(cleaned);
  return isNaN(floatVal) ? '' : floatVal.toFixed(2);
}

function parseMLPrice(element) {
  const fraction = element.querySelector('.andes-money-amount__fraction')?.innerText.replace(/\./g, '').trim() || '';
  const cents = element.querySelector('.andes-money-amount__cents')?.innerText.trim() || '';
  if (!fraction) return '';
  return cents ? `${fraction}.${cents}` : `${fraction}.00`;
}

function parseAmazonTitleFromUrl(url) {
  try {
    const urlObj = new URL(url);
    const parts = urlObj.pathname.split('/').filter(Boolean);
    const dpIndex = parts.indexOf('dp');
    if (dpIndex > 0) {
      const slug = parts[dpIndex - 1];
      if (slug && slug !== 'gp' && slug !== 'product') {
        let parsedTitle = decodeURIComponent(slug).replace(/-/g, ' ').trim();
        if (parsedTitle === parsedTitle.toLowerCase()) {
          parsedTitle = parsedTitle
            .split(/\s+/)
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(' ');
        }
        return parsedTitle;
      }
    }
  } catch {
    /* ignora */
  }
  return '';
}

function parseShopeeTitleFromUrl(url) {
  try {
    const urlObj = new URL(url);
    const parts = urlObj.pathname.split('/').filter(Boolean);
    for (const part of parts) {
      if (part.includes('-i.')) {
        const slug = part.split('-i.')[0];
        if (slug && slug.length > 2) {
          return decodeURIComponent(slug).replace(/-/g, ' ').trim();
        }
      }
    }
    if (parts.length > 0) {
      const lastPart = parts[parts.length - 1];
      if (lastPart !== 'product' && !/^\d+$/.test(lastPart) && !lastPart.includes('.')) {
        return decodeURIComponent(lastPart).replace(/-/g, ' ').trim();
      }
    }
  } catch {
    /* ignora */
  }
  return '';
}

function getJsonLdProductData() {
  const scripts = document.querySelectorAll('script[type="application/ld+json"]');
  for (const script of scripts) {
    try {
      const data = JSON.parse(script.textContent);
      const items = Array.isArray(data) ? data : [data];
      for (const item of items) {
        if (
          item['@type'] === 'Product' ||
          item['@type'] === 'ProductModel' ||
          (item['@context'] && String(item['@context']).includes('schema.org') && item.name)
        ) {
          const name = item.name;
          const image = Array.isArray(item.image) ? item.image[0] : item.image;
          let price = '';
          if (item.offers) {
            const offers = item.offers;
            if (Array.isArray(offers)) {
              price = offers[0]?.price || offers[0]?.lowPrice || '';
            } else {
              price = offers.price || offers.lowPrice || offers.highPrice || '';
              if (!price && Array.isArray(offers.offers)) {
                price = offers.offers[0]?.price || offers.offers[0]?.lowPrice || '';
              }
            }
          }
          return { name, image, price };
        }
      }
    } catch {
      /* ignora */
    }
  }
  return null;
}

function findPricesByTextScanning() {
  let price = '';
  let originalPrice = '';

  try {
    const elements = Array.from(document.querySelectorAll('div, span, p, font, h1, h2, h3, del, s, b, strong'));
    const priceRegex = /(?:R\$|US\$|\$|€|£)\s*\d+(?:[.,]\d+)?/i;

    const candidateElements = elements.filter((el) => {
      const text = (el.innerText || el.textContent || '').trim();
      if (text.length < 3 || text.length > 25) return false;
      const hasCurrency = ['R$', '$', 'US$', '€', '£'].some((sym) => text.includes(sym));
      if (!hasCurrency) return false;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return false;
      return priceRegex.test(text);
    });

    candidateElements.sort((a, b) => {
      const sizeA = parseFloat(window.getComputedStyle(a).fontSize) || 0;
      const sizeB = parseFloat(window.getComputedStyle(b).fontSize) || 0;
      return sizeB - sizeA;
    });

    if (candidateElements.length > 0) {
      const promoEl = candidateElements[0];
      price = cleanPriceString(promoEl.innerText || promoEl.textContent);

      const strikeElements = candidateElements.filter((el) => {
        const style = window.getComputedStyle(el);
        return (
          style.textDecoration.includes('line-through') ||
          el.tagName === 'DEL' ||
          el.tagName === 'S' ||
          el.closest('del, s') !== null
        );
      });

      if (strikeElements.length > 0) {
        originalPrice = cleanPriceString(strikeElements[0].innerText || strikeElements[0].textContent);
      } else {
        const otherPrices = candidateElements.filter((el) => {
          const pVal = cleanPriceString(el.innerText || el.textContent);
          return el !== promoEl && parseFloat(pVal) > parseFloat(price);
        });
        if (otherPrices.length > 0) {
          originalPrice = cleanPriceString(otherPrices[0].innerText || otherPrices[0].textContent);
        }
      }
    }
  } catch (e) {
    console.error('[ContentScript] Erro no text scanning de preços:', e);
  }

  return { price, originalPrice };
}
