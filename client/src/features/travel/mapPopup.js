export const makeAddressPopup = (title, address) => {
  const body = document.createElement('div');
  const label = document.createElement('strong');
  label.textContent = title;
  body.append(label, document.createElement('br'), address || '');
  return body;
};
