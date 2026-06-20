const STORAGE_KEY = 'wc2026BookingDraft';
const WALLET_ADDRESS = '0x042b01de3dcab66f3465f1d4e1cebbf00f618d2f';
const EXCHANGE_FALLBACK = 3500;
const ETHERSCAN_API_KEY = 'YourApiKeyToken';

const PACKAGES = {
  '15sec': { label: 'Kickoff Spot', duration: '15 seconds', usd: 2500 },
  '30sec': { label: 'Champion Cut', duration: '30 seconds', usd: 5500 },
  '45sec': { label: 'Stadium Slot', duration: '45 seconds', usd: 8500 },
  '60sec': { label: 'Trophy Takeover', duration: '60 seconds', usd: 12000 },
};

let watcherInterval = null;

const todayPlusOne = () => {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

function saveDraft(draft) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
}

function loadDraft() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  } catch {
    return null;
  }
}

function getSelectedPackageId() {
  return document.querySelector('.package-card.selected')?.dataset.package || '15sec';
}

function clearWatcher() {
  if (watcherInterval) {
    clearInterval(watcherInterval);
    watcherInterval = null;
  }
}

function setStatus(message, type = '') {
  const statusBox = document.getElementById('statusBox');
  if (!statusBox) return;
  statusBox.className = `status${type ? ` ${type}` : ''}`;
  statusBox.textContent = message;
}

function showSuccess(reference, txHash = '') {
  const successPanel = document.getElementById('successPanel');
  const bookingRef = document.getElementById('bookingRef');
  const txHashEl = document.getElementById('txHash');

  if (bookingRef) bookingRef.textContent = reference;
  if (txHashEl) {
    txHashEl.innerHTML = txHash
      ? `<a href="https://etherscan.io/tx/${txHash}" target="_blank" rel="noreferrer">${txHash}</a>`
      : '—';
  }
  if (successPanel) {
    successPanel.hidden = false;
    successPanel.scrollIntoView({ behavior: 'smooth' });
  }
}

function resetSuccessState() {
  const successPanel = document.getElementById('successPanel');
  const bookingRef = document.getElementById('bookingRef');
  const txHashEl = document.getElementById('txHash');

  if (successPanel) successPanel.hidden = true;
  if (bookingRef) bookingRef.textContent = 'WC2026-00000';
  if (txHashEl) txHashEl.textContent = '—';
  setStatus('');
}

function markPackageSelected(packageId) {
  document.querySelectorAll('.package-card').forEach((card) => {
    card.classList.toggle('selected', card.dataset.package === packageId);
  });

  const selectedPackage = PACKAGES[packageId] || PACKAGES['15sec'];
  const summaryPackage = document.getElementById('summaryPackage');
  const summaryTotal = document.getElementById('summaryTotal');

  if (summaryPackage) summaryPackage.textContent = selectedPackage.label;
  if (summaryTotal) summaryTotal.textContent = `$${selectedPackage.usd.toLocaleString()}`;
}

function validateBookingForm() {
  const requiredIds = ['contactName', 'businessName', 'email', 'phone', 'industry', 'brief', 'country'];
  const missing = requiredIds.filter((id) => {
    const element = document.getElementById(id);
    return !element || !String(element.value || '').trim();
  });

  if (missing.length) {
    setStatus('Please complete all required fields before continuing.', 'error');
    return false;
  }

  return true;
}

function continueToPayment() {
  if (!validateBookingForm()) return;

  const packageId = getSelectedPackageId();
  const packageInfo = PACKAGES[packageId] || PACKAGES['15sec'];

  saveDraft({
    packageId,
    packageInfo,
    contactName: document.getElementById('contactName').value.trim(),
    businessName: document.getElementById('businessName').value.trim(),
    email: document.getElementById('email').value.trim(),
    phone: document.getElementById('phone').value.trim(),
    industry: document.getElementById('industry').value.trim(),
    brief: document.getElementById('brief').value.trim(),
    country: document.getElementById('country').value.trim(),
    airDate: todayPlusOne(),
  });

  window.location.href = 'payment.html';
}

async function fetchEthPrice() {
  try {
    const response = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd');
    const data = await response.json();
    return data?.ethereum?.usd || EXCHANGE_FALLBACK;
  } catch {
    return EXCHANGE_FALLBACK;
  }
}

function ethAmount(usd, price) {
  return (usd / price).toFixed(6);
}

function initLandingPage() {
  document.querySelectorAll('.package-card').forEach((card) => {
    card.addEventListener('click', () => markPackageSelected(card.dataset.package));
  });

  document.getElementById('continueBtn')?.addEventListener('click', continueToPayment);
  markPackageSelected(getSelectedPackageId());
}

function setPane(tabName) {
  const walletPane = document.getElementById('walletPane');
  const manualPane = document.getElementById('manualPane');
  if (!walletPane || !manualPane) return;

  document.querySelectorAll('.tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.tab === tabName);
  });

  walletPane.classList.toggle('active', tabName === 'wallet');
  manualPane.classList.toggle('active', tabName === 'manual');
}

function getEthAmount() {
  return (document.getElementById('ethAmount')?.textContent || '0 ETH').replace(' ETH', '').trim();
}

function absBigInt(value) {
  return value < 0n ? -value : value;
}

async function connectWallet() {
  if (!window.ethereum) {
    throw new Error('No Ethereum wallet found. Install MetaMask or another Web3 wallet.');
  }

  const provider = new ethers.BrowserProvider(window.ethereum);
  await provider.send('eth_requestAccounts', []);
  const network = await provider.getNetwork();

  if (network.chainId !== 1n) {
    throw new Error('Switch your wallet to Ethereum Mainnet before paying.');
  }

  return provider;
}

async function payWithWallet() {
  const button = document.getElementById('walletPayBtn');
  const ethAmountValue = getEthAmount();

  if (!ethAmountValue || Number.isNaN(Number(ethAmountValue))) {
    setStatus('Could not determine the ETH amount for this booking.', 'error');
    return;
  }

  try {
    resetSuccessState();
    clearWatcher();

    if (button) {
      button.disabled = true;
      button.textContent = 'Connecting wallet...';
    }

    const provider = await connectWallet();
    const signer = await provider.getSigner();
    const fromAddress = await signer.getAddress();

    setStatus('Wallet connected. Approve the transaction in your wallet.', 'pending');
    if (button) button.textContent = 'Waiting for confirmation...';

    const tx = await signer.sendTransaction({
      to: WALLET_ADDRESS,
      value: ethers.parseEther(ethAmountValue),
    });

    setStatus(`Transaction submitted: ${tx.hash}. Waiting for confirmation...`, 'pending');
    const receipt = await tx.wait();
    const txHash = receipt?.hash || tx.hash;
    const bookingRef = `WC2026-${Math.floor(10000 + Math.random() * 90000)}`;

    setStatus(`Payment confirmed on Ethereum mainnet from ${fromAddress}.`, 'ok');
    showSuccess(bookingRef, txHash);
  } catch (error) {
    setStatus(error?.message || 'Payment failed.', 'error');
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = 'Connect wallet and pay';
    }
  }
}

async function fetchWalletTransactions() {
  const baseUrl = `https://api.etherscan.io/api?module=account&action=txlist&address=${WALLET_ADDRESS}&startblock=0&endblock=99999999&page=1&offset=20&sort=desc`;

  try {
    const response = await fetch(`${baseUrl}&apikey=${ETHERSCAN_API_KEY}`);
    const data = await response.json();
    if (data.status === '1' && Array.isArray(data.result)) return data.result;
  } catch {
    // fallback below
  }

  try {
    const response = await fetch(baseUrl);
    const data = await response.json();
    if (data.status === '1' && Array.isArray(data.result)) return data.result;
  } catch {
    // ignore network errors and keep polling
  }

  return null;
}

async function startWatcher(ethAmountValue) {
  clearWatcher();

  const statusBox = document.getElementById('statusBox');
  const seenHashes = new Set();
  const expectedWei = ethers.parseEther(ethAmountValue);
  const tolerance = expectedWei / 50n;

  try {
    const snapshot = await fetchWalletTransactions();
    snapshot?.forEach((tx) => seenHashes.add(tx.hash));
  } catch {
    // ignore initial snapshot errors
  }

  const poll = async () => {
    if (statusBox) statusBox.textContent = 'Checking Etherscan for your transfer...';

    try {
      const transactions = await fetchWalletTransactions();
      if (!transactions) return;

      for (const tx of transactions) {
        if (seenHashes.has(tx.hash)) continue;
        seenHashes.add(tx.hash);

        const incoming = String(tx.to || '').toLowerCase() === WALLET_ADDRESS.toLowerCase();
        if (!incoming) continue;

        const receivedWei = BigInt(tx.value || '0');
        if (absBigInt(receivedWei - expectedWei) <= tolerance) {
          clearWatcher();
          setStatus('Payment confirmed on-chain.', 'ok');
          const bookingRef = `WC2026-${Math.floor(10000 + Math.random() * 90000)}`;
          showSuccess(bookingRef, tx.hash);
          return;
        }
      }
    } catch {
      // keep polling
    }
  };

  await poll();
  watcherInterval = setInterval(poll, 12000);
}

async function initPaymentPage() {
  const draft = loadDraft();
  if (!draft) {
    window.location.replace('index.html#booking');
    return;
  }

  const packageInfo = draft.packageInfo || PACKAGES[draft.packageId] || PACKAGES['15sec'];
  const ethPrice = await fetchEthPrice();
  const amount = ethAmount(packageInfo.usd, ethPrice);

  const setText = (id, value) => {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
  };

  setText('orderPackage', packageInfo.label);
  setText('orderBusiness', draft.businessName || '—');
  setText('orderContact', draft.contactName || '—');
  setText('orderEmail', draft.email || '—');
  setText('orderTotal', `$${packageInfo.usd.toLocaleString()}`);
  setText('airDate', draft.airDate || todayPlusOne());
  setText('walletAddress', WALLET_ADDRESS);
  setText('ethAmount', `${amount} ETH`);

  resetSuccessState();
  setPane('wallet');

  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => setPane(tab.dataset.tab));
  });

  document.getElementById('walletPayBtn')?.addEventListener('click', payWithWallet);
  document.getElementById('manualConfirmBtn')?.addEventListener('click', async () => {
    setStatus('Monitoring Etherscan for an incoming transfer...', 'pending');
    await startWatcher(amount);
  });

  document.getElementById('copyBtn')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(WALLET_ADDRESS);
      setStatus('Wallet address copied to clipboard.', 'ok');
    } catch {
      setStatus('Could not copy the address in this browser.', 'error');
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  if (document.body.dataset.page === 'landing') {
    initLandingPage();
  }

  if (document.body.dataset.page === 'payment') {
    initPaymentPage();
  }
});