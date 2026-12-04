// Idempotent demo seed & media backfill. Every seeded user/store/product/review is flagged is_demo = true.
const bcrypt = require('bcrypt');
const { pool } = require('./query');
const migrate = require('./migrate');

const CATS = [
  ['coffee', 'Ethiopian Coffee', 'የኢትዮጵያ ቡና'],
  ['spices', 'Food & Spices', 'ምግብ እና ቅመማ ቅመም'],
  ['clothing', 'Fashion & Clothing', 'ፋሽን እና ባህላዊ ልብስ'],
  ['crafts', 'Handicrafts', 'የእጅ ሥራዎች'],
  ['leather', 'Leather Goods', 'የቆዳ ዕቃዎች'],
  ['jewelry', 'Jewelry', 'ጌጣጌጥ'],
  ['honey', 'Honey', 'ማር'],
  ['books', 'Books & Stationery', 'መጻሕፍት እና የጽሕፈት መሳሪያ'],
  ['beauty', 'Beauty & Personal Care', 'ውበት እና የግል እንክብካቤ'],
  ['gifts', 'Gifts', 'ስጦታዎች'],
  ['electronics', 'Electronics', 'ኤሌክትሮኒክስ'],
  ['furniture', 'Home & Furniture', 'ቤት እና የቤት ዕቃዎች'],
];

const REGIONS = [
  ['Addis Ababa', 80, 1500, 1, 2], ['Dire Dawa', 150, 2500, 2, 4], ['Oromia', 170, 3000, 2, 5],
  ['Amhara', 170, 3000, 2, 5], ['Sidama', 170, 3000, 2, 5], ['Tigray', 220, null, 4, 8],
  ['Central Ethiopia', 170, 3000, 2, 5], ['South Ethiopia', 190, null, 3, 6], ['Harari', 170, 3000, 2, 4],
];

// [nameEn, nameAm, cat, price, sale, stock, storeIdx, featured, descEn, descAm, imageFit, images[]]
const PRODUCTS = [
  ['Clay Jebena Coffee Pot', 'የሸክላ ጀበና', 'coffee', 650, null, 25, 0, true, 'Hand-formed terracotta clay pot crafted for traditional Ethiopian coffee ceremonies.', 'ለቡና ሥነ ሥርዓት የሚሆን በእጅ የተሠራ የሸክላ ጀበና።', 'cover', ['/images/products/clay-jebena-coffee-pot.jpg', '/images/products/clay-jebena-coffee-pot-2.jpg']],
  ['Roasted Coffee Beans 500g', 'የተጠበሰ ቡና 500ግ', 'coffee', 420, 380, 60, 0, true, 'Medium-roast whole Sidama Arabica beans, packed fresh in 500g bags.', 'መካከለኛ የተጠበሰ ሙሉ የሲዳማ ቡና፣ በ500 ግራም ከረጢት።', 'cover', ['/images/products/roasted-coffee-beans-500g.jpg', '/images/products/roasted-coffee-beans-500g-2.jpg']],
  ['Rekebot Coffee Cups (set of 6)', 'የሬከቦት ስኒዎች (6)', 'coffee', 540, null, 18, 0, false, 'Six traditional porcelain handleless sini cups paired with coffee ceremony service.', 'ስድስት የቡና ስኒዎች ከሬከቦት አገልግሎት ጋር።', 'cover', ['/images/products/rekebot-coffee-cups-set-of-6.jpg', '/images/products/rekebot-coffee-cups-set-of-6-2.jpg']],
  ['Berbere Spice Blend 250g', 'በርበሬ ቅመም 250ግ', 'spices', 180, null, 80, 1, true, 'Sun-dried ground chili and aromatic Ethiopian spice blend for stews.', 'ለወጥ የሚሆን በጥራት የተዘጋጀ የተፈጨ በርበሬ ቅመም።', 'cover', ['/images/products/berbere-spice-blend-250g.jpg']],
  ['Mitmita Chili Powder 100g', 'ሚጥሚጣ 100ግ', 'spices', 95, null, 70, 1, false, 'Fiery bird’s-eye chili, korarima cardamom, and clove spice blend.', 'በጣም ቅመም ያለው የተዘጋጀ ሚጥሚጣ።', 'cover', ['/images/products/mitmita-chili-powder-100g.jpg']],
  ['Teff Flour 2kg', 'የጤፍ ዱቄት 2ኪግ', 'spices', 320, 290, 45, 1, true, 'Finely stone-milled whole-grain ivory teff flour for injera and baking.', 'ለእንጀራ የሚሆን ጥራት ያለው የጤፍ ዱቄት።', 'cover', ['/images/products/teff-flour-2kg.jpg', '/images/products/teff-flour-2kg-2.jpg']],
  ['Cotton Habesha Kemis', 'የጥጥ ሀበሻ ቀሚስ', 'clothing', 3200, null, 8, 2, true, 'Hand-woven Ethiopian cotton dress detailed with traditional geometric tilet embroidery.', 'በእጅ የተሸመነ የጥጥ ሀበሻ ቀሚስ ከጥለት ጋር።', 'cover', ['/images/products/cotton-habesha-kemis.jpg', '/images/products/cotton-habesha-kemis-2.jpg']],
  ['Handwoven Gabi Throw', 'በእጅ የተሸመነ ጋቢ', 'clothing', 1800, 1550, 12, 2, false, 'Plush four-layer handwoven cotton throw, woven by master weavers in Addis Ababa.', 'ሞቃት እና ለስላሳ የጥጥ ጋቢ።', 'cover', ['/images/products/handwoven-gabi-throw.jpg']],
  ['Cotton Netela Scarf', 'የጥጥ ነጠላ', 'clothing', 650, null, 30, 2, false, 'Lightweight handwoven cotton netela wrap with classic woven border.', 'ቀለል ያለ በእጅ የተሸመነ የጥጥ ነጠላ።', 'cover', ['/images/products/cotton-netela-scarf.jpg']],
  ['Woven Mesob Basket', 'የሽመና መሶብ', 'crafts', 1400, null, 10, 3, true, 'Hand-coiled colorful natural straw mesob pedestal basket with fitted conical lid.', 'ክዳን ያለው በእጅ የተሸመነ ባለቀለም መሶብ።', 'cover', ['/images/products/woven-mesob-basket.jpg', '/images/products/woven-mesob-basket-2.jpg']],
  ['Wooden Serving Tray', 'የእንጨት ትሪ', 'crafts', 480, null, 22, 3, false, 'Handcrafted solid hardwood serving tray finished with dark metal handles.', 'በእጅ የተሠራ የእንጨት መስተንግዶ ትሪ።', 'cover', ['/images/products/wooden-serving-tray.jpg']],
  ['Leather Messenger Bag', 'የቆዳ ቦርሳ', 'leather', 2400, 2100, 9, 3, true, 'Hand-stitched full-grain Ethiopian leather satchel with solid brass buckles.', 'በእጅ የተሰፋ ጥራት ያለው የቆዳ ቦርሳ።', 'cover', ['/images/products/leather-messenger-bag.jpg', '/images/products/leather-messenger-bag-2.jpg']],
  ['Leather Sandals', 'የቆዳ ጫማ', 'leather', 950, null, 20, 3, false, 'Artisan-stitched flat leather sandals with adjustable buckle straps, sizes 38–44.', 'በእጅ የተሰፋ ጠፍጣፋ የቆዳ ጫማ።', 'cover', ['/images/products/leather-sandals.jpg']],
  ['Silver Cross Pendant', 'የብር መስቀል', 'jewelry', 1250, null, 14, 2, false, 'Traditional Ethiopian filigree lattice silver pendant inspired by Lalibela metalwork.', 'በባህላዊ የላሊበላ ዲዛይን የተሠራ የብር መስቀል።', 'cover', ['/images/products/silver-cross-pendant.jpg', '/images/products/silver-cross-pendant-2.jpg']],
  ['Wild Forest Honey 1kg', 'የደን ማር 1ኪግ', 'honey', 750, null, 35, 1, true, 'Unfiltered raw highland forest honey harvested by Ethiopian beekeepers, 1kg glass jar.', 'ጥሬ የደን ማር በ1 ኪሎ የመስታወት ማሰሮ።', 'cover', ['/images/products/wild-forest-honey-1kg.jpg']],
  ['Tej Honey (for brewing) 2kg', 'ለጠጅ የሚሆን ማር 2ኪግ', 'honey', 1300, 1150, 15, 1, false, 'Rich golden blossom honey traditionally used for home brewing tej and culinary sweetening.', 'ለጠጅ እና ለምግብነት የሚሆን ጥራት ያለው ማር።', 'cover', ['/images/products/tej-honey-for-brewing-2kg.jpg']],
  ['Ethiopian Cookbook', 'የኢትዮጵያ ምግብ አዘገጃጀት', 'books', 520, null, 40, 0, false, 'Illustrated culinary guide covering regional dishes in English and Amharic.', 'በእንግሊዝኛ እና በአማርኛ የተጻፈ የምግብ አዘገጃጀት መጽሐፍ።', 'cover', ['/images/products/ethiopian-cookbook.jpg']],
  ['Shea & Honey Body Butter', 'የሺአ እና ማር የሰውነት ቅባት', 'beauty', 280, null, 50, 1, false, 'Whipped moisturizing body butter made with cold-pressed shea and raw honey, 200ml.', 'ከሺአ ቅቤ እና ማር የተዘጋጀ የሰውነት እርጥበት ቅባት።', 'cover', ['/images/products/shea-honey-body-butter.jpg']],
  ['Coffee Ceremony Gift Set', 'የቡና ሥነ ሥርዓት የስጦታ ስብስብ', 'gifts', 2600, 2300, 6, 0, true, 'Complete Ethiopian ceremony gift bundle with jebena, sini cups, and roasted beans.', 'ጀበና፣ ስኒዎች እና የተጠበሰ ቡና ያካተተ የስጦታ ስብስብ።', 'cover', ['/images/products/coffee-ceremony-gift-set.jpg']],
  ['Studio ANC Wireless Headphones', 'ገመድ አልባ የጆሮ ማዳመጫ', 'electronics', 4850, 4290, 16, 4, true, 'Active noise-cancelling over-ear headphones with protective travel case and crisp studio audio.', 'ድምጽ የሚከላከል ዘመናዊ ገመድ አልባ የጆሮ ማዳመጫ ከቦርሳ ጋር።', 'contain', ['/images/products/studio-anc-wireless-headphones.jpg']],
  ['AMOLED Smartwatch Pro', 'ዘመናዊ ሰዓት (Smartwatch)', 'electronics', 3900, null, 24, 4, true, 'Vibrant AMOLED display smartwatch with fitness tracking, notifications, and 10-day battery life.', 'የጤና እና የስፖርት ክትትል ያለው ዘመናዊ ስማርት ሰዓት።', 'contain', ['/images/products/amoled-smartwatch-pro.jpg']],
  ['Fast-Charge Power Bank 20000mAh', 'ፈጣን ፓወር ባንክ 20000mAh', 'electronics', 1950, 1750, 32, 4, false, 'High-capacity portable battery charger with USB-C fast charging and braided cable.', 'ፈጣን ቻርጅ የሚያደርግ 20000mAh ተንቀሳቃሽ ባትሪ።', 'contain', ['/images/products/solar-power-bank-20000mah.jpg']],
  ['Compact Bluetooth Speaker', 'ተንቀሳቃሽ ብሉቱዝ ስፒከር', 'electronics', 2450, null, 19, 4, false, 'Splash-resistant cylindrical wireless speaker with deep bass for indoor and outdoor gatherings.', 'ጥራት ያለው ድምጽ ያለው ተንቀሳቃሽ ብሉቱዝ ስፒከር።', 'contain', ['/images/products/compact-bluetooth-speaker.jpg']],
  ['Solid Acacia Wood Coffee Table', 'የግራር እንጨት የሳሎን ጠረጴዛ', 'furniture', 6800, 6100, 5, 4, true, 'Hand-finished solid wood centerpiece coffee table with lower storage shelf for modern homes.', 'ከጠንካራ እንጨት የተሠራ ዘመናዊ የሳሎን ጠረጴዛ።', 'cover', ['/images/products/acacia-wood-coffee-table.jpg']],
  ['Handwoven Leather Floor Pouf', 'በእጅ የተሰፋ የቆዳ መቀመጫ', 'furniture', 2950, null, 11, 4, false, 'Hand-embroidered stitched leather floor ottoman filled with dense supportive cotton.', 'በባህላዊ ጥለት የተሰፋ ምቹ የቆዳ መቀመጫ።', 'cover', ['/images/products/handwoven-floor-pouf-ottoman.jpg']],
];

const STORES = [
  ['Sidama Roast House', 'Hawassa', 'Sidama', 'Specialty Ethiopian coffee and traditional roasting ware (sample data).', '/images/stores/sidama-roast-house.jpg'],
  ['Addis Pantry', 'Addis Ababa', 'Addis Ababa', 'Fresh spices, forest honey, and pantry staples from Addis Ababa (sample data).', '/images/stores/addis-pantry.jpg'],
  ['Shiro Meda Weavers', 'Addis Ababa', 'Addis Ababa', 'Handwoven cotton Habesha textiles and silver filigree (sample data).', '/images/stores/shiro-meda-weavers.jpg'],
  ['Bahir Dar Makers', 'Bahir Dar', 'Amhara', 'Woven mesob baskets, woodwork, and stitched leathercraft (sample data).', '/images/stores/bahir-dar-makers.jpg'],
  ['Addis Tech & Living', 'Addis Ababa', 'Addis Ababa', 'Curated consumer electronics and handcrafted home furniture (sample data).', '/images/stores/addis-tech-hub.jpg'],
];

const DEMO_REVIEWS = [
  ['clay-jebena-coffee-pot', 5, 'Authentic ceremony craftsmanship', 'Heats evenly over charcoal and pours smoothly without dripping.'],
  ['roasted-coffee-beans-500g', 5, 'Bright floral Sidama aroma', 'Freshly roasted whole beans with rich bergamot and cocoa notes.'],
  ['cotton-habesha-kemis', 5, 'Intricate woven tilet border', 'Soft breathable cotton and clean hand-stitched embroidery.'],
  ['woven-mesob-basket', 5, 'Vibrant centerpiece basket', 'Tight weave, sturdy lid, and true-to-photo traditional colors.'],
];

async function upsertCatalogAndMedia(c) {
  const { rows: [adm] } = await c.query("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1");
  const adminId = adm?.id;
  const hash = await bcrypt.hash('Passw0rd!', 12);

  // Ensure all 5 demo stores exist and carry banners
  const storeIds = [];
  for (let i = 0; i < STORES.length; i++) {
    const [name, city, region, desc, bannerUrl] = STORES[i];
    const email = `seller${i + 1}@ethiomarket.test`;
    const slug = name.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
    let { rows: [st] } = await c.query('SELECT id FROM stores WHERE slug = $1', [slug]);
    if (!st) {
      let { rows: [u] } = await c.query('SELECT id FROM users WHERE email = $1', [email]);
      if (!u) {
        ({ rows: [u] } = await c.query(
          'INSERT INTO users(full_name, email, password_hash, role, is_demo) VALUES ($1,$2,$3,$4,true) RETURNING id',
          [`${name} Owner`, email, hash, 'seller']));
      }
      let { rows: [sp] } = await c.query('SELECT id FROM seller_profiles WHERE user_id = $1', [u.id]);
      if (!sp) {
        ({ rows: [sp] } = await c.query(
          `INSERT INTO seller_profiles(user_id, business_name, region, city, status, reviewed_by, reviewed_at)
           VALUES ($1,$2,$3,$4,'approved',$5,now()) RETURNING id`,
          [u.id, name, region, city, adminId]));
      }
      ({ rows: [st] } = await c.query(
        `INSERT INTO stores(seller_profile_id, slug, name, region, city, description_en, banner_url, logo_url, is_active, is_demo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$7,true,true) RETURNING id`,
        [sp.id, slug, name, region, city, desc, bannerUrl]));
    } else {
      await c.query(
        `UPDATE stores SET description_en = $2, banner_url = COALESCE(banner_url, $3), logo_url = COALESCE(logo_url, $3) WHERE id = $1 AND is_demo`,
        [st.id, desc, bannerUrl]);
    }
    storeIds.push(st.id);
  }

  // Ensure all 12 categories exist with bilingual names and photos
  const catIds = {};
  for (let i = 0; i < CATS.length; i++) {
    const [slug, en, am] = CATS[i];
    const imageUrl = `/images/categories/${slug}.jpg`;
    let { rows: [cat] } = await c.query('SELECT id FROM categories WHERE slug = $1', [slug]);
    if (!cat) {
      ({ rows: [cat] } = await c.query('INSERT INTO categories(slug, image_url, sort_order) VALUES ($1,$2,$3) RETURNING id', [slug, imageUrl, i]));
    } else {
      await c.query('UPDATE categories SET image_url = COALESCE(image_url, $2), sort_order = $3 WHERE id = $1', [cat.id, imageUrl, i]);
    }
    await c.query(
      `INSERT INTO category_translations(category_id, locale, name) VALUES ($1,'en',$2),($1,'am',$3)
       ON CONFLICT (category_id, locale) DO UPDATE SET name = EXCLUDED.name`,
      [cat.id, en, am]);
    catIds[slug] = cat.id;
  }

  // Ensure all 25 demo products exist with variants & multi-image rows
  for (const [i, p] of PRODUCTS.entries()) {
    const [en, am, cat, base, sale, stock, si, feat, den, dam, imageFit, imgs] = p;
    const slug = en.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    let { rows: [prod] } = await c.query('SELECT id FROM products WHERE slug = $1', [slug]);
    if (!prod) {
      ({ rows: [prod] } = await c.query(
        `INSERT INTO products(store_id, category_id, slug, base_price, sale_price, status, is_featured, sold_count, image_fit, is_demo, created_at)
         VALUES ($1,$2,$3,$4,$5,'active',$6,$7,$8,true, now() - ($9 || ' days')::interval) RETURNING id`,
        [storeIds[si], catIds[cat], slug, base, sale, feat, (i * 7) % 40, imageFit, String(i)]));
      await c.query(
        'INSERT INTO product_translations(product_id, locale, name, description) VALUES ($1,$2,$3,$4), ($1,$5,$6,$7)',
        [prod.id, 'en', en, den, 'am', am, dam]);
      await c.query(
        'INSERT INTO product_variants(product_id, sku, stock_quantity, is_default) VALUES ($1,$2,$3,true)',
        [prod.id, `DEMO-${String(i + 1).padStart(3, '0')}`, stock]);
    } else {
      await c.query('UPDATE products SET image_fit = $2 WHERE id = $1', [prod.id, imageFit]);
    }
    const { rows: [{ n: imgCount }] } = await c.query('SELECT COUNT(*)::int AS n FROM product_images WHERE product_id = $1', [prod.id]);
    if (imgCount === 0) {
      for (const [idx, url] of imgs.entries()) {
        await c.query(
          'INSERT INTO product_images(product_id, url, alt_en, alt_am, sort_order, is_primary) VALUES ($1,$2,$3,$4,$5,$6)',
          [prod.id, url, en, am, idx, idx === 0]);
      }
    }
  }

  // Ensure home promo banner exists alongside top bar banner
  await c.query("UPDATE banners SET placement = 'top' WHERE id = 1 AND placement = 'home'");
  const { rows: [homeBanner] } = await c.query("SELECT id FROM banners WHERE placement = 'home' LIMIT 1");
  if (!homeBanner) {
    await c.query(
      `INSERT INTO banners(placement, title_en, title_am, subtitle_en, subtitle_am, image_url, link_url, sort_order, is_active)
       VALUES ('home','Fresh Ethiopian Harvest & Craft','አዲስ የኢትዮጵያ ምርት እና የእጅ ሥራዎች','Direct from highland coffee growers, spice blenders, and studio artisans.','ከኢትዮጵያ ገበሬዎችና ባለሙያዎች በቀጥታ።','/images/banners/harvest-promo.jpg','/products?onSale=true',1,true)`);
  }

  // Ensure demo customer reviews exist on selected non-honey products (preserve honey review test invariant)
  const { rows: [cust] } = await c.query("SELECT id FROM users WHERE email = 'customer@ethiomarket.test'");
  if (cust) {
    for (const [slug, rating, title, body] of DEMO_REVIEWS) {
      const { rows: [pr] } = await c.query('SELECT id FROM products WHERE slug = $1', [slug]);
      if (!pr) continue;
      await c.query(
        `INSERT INTO reviews(product_id, user_id, rating, title, body, status, is_demo)
         VALUES ($1,$2,$3,$4,$5,'visible',true) ON CONFLICT (product_id, user_id) DO NOTHING`,
        [pr.id, cust.id, rating, title, body]);
      await c.query(
        `UPDATE products SET
           rating_avg = COALESCE((SELECT ROUND(AVG(rating)::numeric,2) FROM reviews WHERE product_id=$1 AND status='visible'),0),
           rating_count = (SELECT COUNT(*) FROM reviews WHERE product_id=$1 AND status='visible')
         WHERE id = $1`, [pr.id]);
    }
  }
}

async function seed() {
  await migrate();
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const { rows: [{ n }] } = await c.query('SELECT COUNT(*)::int AS n FROM users');
    if (n === 0) {
      const hash = await bcrypt.hash('Passw0rd!', 12);
      const user = async (name, email, role, phone) => (await c.query(
        'INSERT INTO users(full_name, email, phone, password_hash, role, is_demo) VALUES ($1,$2,$3,$4,$5,true) RETURNING id', [name, email, phone, hash, role])).rows[0].id;
      await user('Demo Admin', 'admin@ethiomarket.test', 'admin', null);
      await user('Demo Customer', 'customer@ethiomarket.test', 'customer', '+251911000001');
      for (const [region, fee, free, mn, mx] of REGIONS) {
        await c.query('INSERT INTO delivery_zones(region, fee, free_delivery_threshold, eta_min_days, eta_max_days) VALUES ($1,$2,$3,$4,$5)', [region, fee, free, mn, mx]);
      }
      await c.query(`INSERT INTO coupons(code, type, value, min_order_total, per_user_limit) VALUES ('WELCOME10','percent',10,500,1), ('FREESHIP','free_delivery',0,1000,3)`);
      await c.query(`INSERT INTO platform_settings(key, value) VALUES ('product_moderation_enabled','true'), ('tax_rate','0'), ('min_order_total','0'), ('site_announcement','"Free delivery in Addis Ababa on orders over 1,500 ETB"')`);
      await c.query(`INSERT INTO banners(placement, title_en, title_am, link_url) VALUES ('top','Fresh from the makers','ከሰሪዎች በቀጥታ','/products')`);
    }
    await upsertCatalogAndMedia(c);
    await c.query('COMMIT');
    console.log('Seeded: admin@ethiomarket.test / customer@ethiomarket.test / seller1..5@ethiomarket.test  (password: Passw0rd!)');
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}

module.exports = seed;
if (require.main === module) seed().then(() => pool.end()).catch((e) => { console.error(e); process.exit(1); });
