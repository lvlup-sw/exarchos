/** The stock report page. The five functions are not written yet. */

/** Tells if the stock of a product is low. */
export function isLow(product) {
  throw new Error(`isLow is not written yet: ${product.sku}`);
}

/** Returns the texts of one product for the table, by column key. */
export function tableCells(product) {
  throw new Error(`tableCells is not written yet: ${product.sku}`);
}

/** Returns the columns of the file. */
export function fileColumns() {
  throw new Error('fileColumns is not written yet');
}

/** Returns the values of one product for the file, by column key. */
export function fileRecord(product) {
  throw new Error(`fileRecord is not written yet: ${product.sku}`);
}

/** Returns the HTML of the page for a list of products. */
export function renderStockReport(products) {
  throw new Error(`renderStockReport is not written yet: ${products.length} products`);
}
