import sharp from 'sharp';
import jsQR from 'jsqr';
import { createWorker } from 'tesseract.js';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Reuse a single Tesseract worker across requests to avoid OOM/timeouts on Render
let ocrWorkerPromise = null;
const getOcrWorker = async () => {
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = createWorker('eng', 1, {
      langPath: path.resolve(__dirname, '../../')
    }).catch((err) => {
      ocrWorkerPromise = null;
      throw err;
    });
  }
  return ocrWorkerPromise;
};

export const checkQrCodeOnly = async (imageBuffer) => {
  try {
    const { data, info } = await sharp(imageBuffer, { failOn: 'none' })
      .resize({ width: 600, withoutEnlargement: true })
      .raw()
      .ensureAlpha()
      .toBuffer({ resolveWithObject: true });

    const qrResult = jsQR(new Uint8ClampedArray(data), info.width, info.height);
    if (qrResult && qrResult.data) {
      const qrData = qrResult.data.toLowerCase();
      if (qrData.includes('upi://pay') || qrData.includes('upi://')) {
        // Flag for Admin review instead of blocking legitimate paying users
        return {
          valid: true,
          hasUpiQr: true,
          warning: '⚠️ સ્ક્રીનશોટમાં UPI QR કોડ દેખાયો છે — કૃપા કરીને રસીદ મેન્યુઅલી તપાસો.'
        };
      }
    }
  } catch (qrErr) {
    console.warn('[OCR Service] jsQR inspection warning:', qrErr.message);
  }
  return { valid: true, hasUpiQr: false };
};

export const validatePaymentScreenshot = async (imageBuffer) => {
  // 1. Fast QR code check
  const qrCheck = await checkQrCodeOnly(imageBuffer);
  if (!qrCheck.valid) return qrCheck;

  // 2. OCR text recognition using singleton Tesseract.js worker
  let ocrText = '';
  let payeeName = 'Not detected';
  let utr = '';
  let ocrWarning = '';

  try {
    const processedBuffer = await sharp(imageBuffer)
      .resize({ width: 1400, withoutEnlargement: true })
      .grayscale()
      .toBuffer();

    const worker = await getOcrWorker();
    const ret = await worker.recognize(processedBuffer);
    ocrText = ret.data.text || '';

    const textLower = ocrText.toLowerCase();

    // Verification keywords standard across GPay, PhonePe, Paytm, BHIM, Bank transfers
    const receiptKeywords = [
      'success', 'successful', 'paid', 'payment', 'transferred', 'completed',
      'utr', 'txn', 'transaction', 'ref', 'gpay', 'phonepe', 'paytm', 'bhim',
      'sent', 'upi', 'to:', 'from:', 'rs', 'received', 'debit', 'credit', 'inr'
    ];

    const hasReceiptKeyword = receiptKeywords.some(keyword => textLower.includes(keyword));

    if (!hasReceiptKeyword) {
      // Do NOT hard-reject paying users (dark mode, Gujarati text, or bank app screenshots);
      // flag for Admin visual verification instead.
      ocrWarning = 'ઓટો-OCR માં પેમેન્ટ કીવર્ડ સ્પષ્ટ વંચાયા નથી — કૃપા કરીને સ્ક્રીનશોટ મેન્યુઅલી તપાસો.';
    }

    // Extract Payee Name
    const payeePatterns = [
      /to\s*:\s*([A-Za-z0-9\s\.\-\&]+)/i,
      /paid\s+to\s+([A-Za-z0-9\s\.\-\&]+)/i,
      /transfer\s+to\s+([A-Za-z0-9\s\.\-\&]+)/i,
      /payment\s+to\s+([A-Za-z0-9\s\.\-\&]+)/i,
      /sent\s+to\s+([A-Za-z0-9\s\.\-\&]+)/i
    ];

    for (const pattern of payeePatterns) {
      const match = ocrText.match(pattern);
      if (match && match[1]) {
        const extracted = match[1].split('\n')[0].trim();
        if (extracted.length > 2 && !/^\d+$/.test(extracted)) {
          payeeName = extracted;
          break;
        }
      }
    }

    // Extract UTR / Transaction Reference (explicit labeled matches only to avoid false-positive 12-digit numbers)
    const utrPatterns = [
      /utr\s*(?:no\.?|number|id)?\s*[:\-\s]?\s*([0-9]{12})/i,
      /upi\s*ref\s*(?:no\.?|number|id)?\s*[:\-\s]?\s*([0-9]{12})/i,
      /ref(?:erence)?\s*(?:no\.?|id)?\s*[:\-\s]?\s*([0-9]{12})/i,
      /txn\s*(?:id|no\.?)?\s*[:\-\s]?\s*([A-Za-z0-9]{10,25})/i
    ];

    for (const pattern of utrPatterns) {
      const match = ocrText.match(pattern);
      if (match && match[1]) {
        utr = match[1].trim();
        break;
      }
    }

  } catch (ocrErr) {
    console.error('[OCR Service] Tesseract extraction error:', ocrErr.message);
    ocrWorkerPromise = null;
    ocrWarning = 'OCR પ્રોસેસિંગમાં વિલંબ — કૃપા કરીને સ્ક્રીનશોટ મેન્યુઅલી તપાસો.';
  }

  return {
    valid: true,
    payeeName,
    utr,
    ocrWarning,
    ocrSnippet: ocrText.slice(0, 300)
  };
};
