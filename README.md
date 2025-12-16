# WooCommerce Product Import Script

This script scrapes product data from safe-life and generates a CSV formatted for a WooCommerce import. It handles complex Variable Products, maps categories (optional), and forces stock status.

## Features
- **Auto-Mapping**: Uses exact WooCommerce CSV headers so no manual mapping is required.
- **Category Mapping**: It can converts source categories to your destination categories (If you set those at the top).

## Setup

1. Ensure `node` is installed.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Add target URLs to `urls.txt` (already included).

## Usage

Run the script to generate your CSV:
```bash
node safelife.js
```

## Import Process

> **⚠️ Important:** This full import will take a **long time**. WooCommerce downloads, resizes, and processes every image.

### Step 1: Upload CSV
Go to **Products > Import** and select the generated file.
![Step 1](step1.png)

### Step 2: Field Mapping
Because the script uses exact headers, **no actions are needed** here.
![Step 2](step2.png)

### Step 3: Run Importer
Start the import and wait for the image downloads to complete.
![Step 3](step3.png)

## Results

### Products Dashboard
Products appear correctly categorized and in stock.
![Products Dashboard](products.png)

### Single Product View
Variations (specs, prices, images) are fully populated and selectable.
![Product Page](product.png)