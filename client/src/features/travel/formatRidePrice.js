export const formatRidePrice = (price, currency) => new Intl.NumberFormat('en-PK', {
  style: 'currency', currency, maximumFractionDigits: 0
}).format(price);
