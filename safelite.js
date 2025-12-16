const fs = require('fs')
const cheerio = require('cheerio')
const urls = ("" + fs.readFileSync('urls.txt')).trim().split(/\s*\n\s*/)
const { save } = require('./utils')

// --- CONFIG ---
const categoryMap = {
  "Pager Systems": "Paging Solutions",
  "Safe-Life": "Brands > Safe-Life",
  "Assistive Technology & Monitoring Devices – Home Care": "Home Care",
  "Fall Prevention Kits & Nursing Alarm Systems": "Fall Prevention"
}

const getMappedCategories = (crumbs) => {
  return crumbs
    .filter(c => c !== 'Home')
    .map(c => categoryMap[c] || c)
    .join(', ')
}

// --- DEEP PRICE FINDER ---
function findPrice($) {
  // 1. Meta Tags
  let price = $('meta[property="product:price:amount"]').attr('content')
  if (price) return price
  price = $('meta[property="og:price:amount"]').attr('content')
  if (price) return price

  // 2. JSON-LD
  try {
    const scripts = $('script[type="application/ld+json"]').get()
    for (let s of scripts) {
      const data = JSON.parse($(s).html())
      if (data['@type'] === 'Product' && data.offers) {
         return Array.isArray(data.offers) ? data.offers[0].price : data.offers.price
      }
      if (data['@graph']) {
        const offer = data['@graph'].find(i => i['@type'] === 'Offer')
        if (offer && offer.price) return offer.price
      }
    }
  } catch (e) {}

  // 3. Visible Text
  return $('.woocommerce-Price-amount.amount').first().text().replace(/[^0-9.]/g, '')
}

function getVariationPrice(v, fallback) {
  let p = v.display_price || v.display_regular_price || (v.display_price_cents ? v.display_price_cents / 100 : null)
  return p ? p : fallback
}

// --- BASE CSV ROW ---
const createBaseRow = () => ({
  'Type': '',
  'SKU': '',
  'Name': '',
  'Published': 1,
  'Is featured?': 0,
  'Visibility in catalog': 'visible',
  'Short description': '',
  'Description': '',
  'Regular price': '',
  'Categories': '',
  'Images': '',
  'Parent': '',

  // --- STOCK & VARIATION FIXES ---
  'Enabled': 1,        // Critical: Keeps variations enabled
  'In stock?': 1,      // 1 = Instock
  'Manage stock': 'no',// Changed Header: Removed '?' and set value to 'no'
  'Stock': '',         // Added: Empty stock column often helps the importer logic
  'Backorders allowed?': 0,

  // Attributes
  'Attribute 1 name': '', 'Attribute 1 value(s)': '', 'Attribute 1 visible': '', 'Attribute 1 global': '',
  'Attribute 2 name': '', 'Attribute 2 value(s)': '', 'Attribute 2 visible': '', 'Attribute 2 global': '',
  'Attribute 3 name': '', 'Attribute 3 value(s)': '', 'Attribute 3 visible': '', 'Attribute 3 global': '',
})

async function run() {
  for (let url of urls) {
    if (!url.includes('/product/')) continue

    try {
      console.log(`Processing: ${url}`)
      let html = await fetch(url).then(r => r.text())
      let $ = cheerio.load(html)

      $('p:contains("Safe-Life")').remove()

      let title = $('.wp-block-post-title').first().text().trim()
      let foundPrice = findPrice($)

      let summary = $('.wc-block-components-product-summary').first().html() || ''
      let description = $('[id="tab-description"]').first().html() || ''
      let info = $('[id="tab-additional_information"]').first().html() || ''
      if(info) description += `<br><h3>Specifications</h3>${info}`

      let rawCrumbs = $('[class="woocommerce-breadcrumb"] a').get().map(a => $(a).text().trim()).slice(1)
      let categories = getMappedCategories(rawCrumbs)
      let imageLinks = $('.woocommerce-product-gallery__wrapper a').get().map(a => $(a).attr('href'))
      let images = imageLinks.join(', ')
      let parentSku = $('[class="sku"]').first().text().trim()
      if (!parentSku) parentSku = 'GEN-' + title.replace(/[^a-zA-Z0-9]/g, '-').toUpperCase().slice(0, 15)

      let variationsData = []
      try {
        let varAttr = $('[data-product_variations]').attr('data-product_variations')
        if (varAttr) variationsData = JSON.parse(varAttr)
      } catch (e) {}
      const isVariable = variationsData.length > 0

      // ==========================================
      // PATH A: VARIABLE PRODUCT
      // ==========================================
      if (isVariable) {

        let attributeMap = {}
        variationsData.forEach(v => {
          for (let key in v.attributes) {
            let cleanKey = key.replace('attribute_', '').replace('pa_', '')
            let attrName = cleanKey.charAt(0).toUpperCase() + cleanKey.slice(1)
            if (!attributeMap[attrName]) attributeMap[attrName] = new Set()
            attributeMap[attrName].add(v.attributes[key])
          }
        })

        // PARENT ROW
        let parentRow = createBaseRow()
        Object.assign(parentRow, {
          'Type': 'variable',
          'SKU': parentSku,
          'Name': title,
          'Short description': summary.trim(),
          'Description': description.trim(),
          'Categories': categories,
          'Images': images,
          'Parent': '',
          'Manage stock': 'no', // Explicit string
          'In stock?': 1,
          'Regular price': ''   // Parent must be empty
        })

        let attrIndex = 1
        for (let [name, valuesSet] of Object.entries(attributeMap)) {
          parentRow[`Attribute ${attrIndex} name`] = name
          parentRow[`Attribute ${attrIndex} value(s)`] = Array.from(valuesSet).join(', ')
          parentRow[`Attribute ${attrIndex} visible`] = 1
          parentRow[`Attribute ${attrIndex} global`] = 1
          attrIndex++
        }

        save(parentRow, 'safelife.csv')

        // VARIATION ROWS
        for (let v of variationsData) {
          let vPrice = getVariationPrice(v, foundPrice)
          let formattedPrice = vPrice ? parseFloat(vPrice).toFixed(2) : ''

          let variationRow = createBaseRow()
          Object.assign(variationRow, {
            'Type': 'variation',
            'SKU': v.sku || `${parentSku}-${v.variation_id}`,
            'Name': title + ' - ' + Object.values(v.attributes).join(', '),
            'Regular price': formattedPrice,
            'Images': v.image && v.image.url ? v.image.url : '',
            'Parent': parentSku,
            'Manage stock': 'no',
            'In stock?': 1,
            'Enabled': 1
          })

          let vAttrIndex = 1
          for (let key in v.attributes) {
            let cleanKey = key.replace('attribute_', '').replace('pa_', '')
            let attrName = cleanKey.charAt(0).toUpperCase() + cleanKey.slice(1)

            variationRow[`Attribute ${vAttrIndex} name`] = attrName
            variationRow[`Attribute ${vAttrIndex} value(s)`] = v.attributes[key]
            variationRow[`Attribute ${vAttrIndex} visible`] = '' // Must be empty
            variationRow[`Attribute ${vAttrIndex} global`] = 1
            vAttrIndex++
          }

          save(variationRow, 'safelife.csv')
        }

      }
      // ==========================================
      // PATH B: SIMPLE PRODUCT
      // ==========================================
      else {
        let formattedPrice = foundPrice ? parseFloat(foundPrice).toFixed(2) : ''

        let simpleRow = createBaseRow()
        Object.assign(simpleRow, {
          'Type': 'simple',
          'SKU': parentSku,
          'Name': title,
          'Short description': summary.trim(),
          'Description': description.trim(),
          'Regular price': formattedPrice,
          'Categories': categories,
          'Images': images,
          'Manage stock': 'no',
          'In stock?': 1
        })
        save(simpleRow, 'safelife.csv')
      }

    } catch (e) {
      console.log(`Error processing ${url}:`, e.message)
    }
  }
}

run()