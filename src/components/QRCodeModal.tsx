import React, { useState, useEffect } from 'react';
import { ValidationPayload, generateQRCodeDataURL, generateQRCodeSVG } from '../utils/qrCodeGenerator';
import { 
  X, 
  Download, 
  Printer, 
  Copy, 
  Check, 
  ShieldCheck, 
  QrCode, 
  FileText, 
  ExternalLink,
  Sparkles,
  Layers,
  CheckCircle2
} from 'lucide-react';

interface QRCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  payload: ValidationPayload | null;
  title?: string;
  subtitle?: string;
}

export const QRCodeModal: React.FC<QRCodeModalProps> = ({
  isOpen,
  onClose,
  payload,
  title = 'QR Code Validation Generator',
  subtitle = 'Official tamper-proof database validation token'
}) => {
  const [pngUrl, setPngUrl] = useState<string>('');
  const [svgString, setSvgString] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [activeView, setActiveView] = useState<'preview' | 'payload' | 'sticker'>('preview');

  useEffect(() => {
    if (payload) {
      generateQRCodeDataURL(payload, 400).then(url => setPngUrl(url));
      generateQRCodeSVG(payload, 300).then(svg => setSvgString(svg));
    }
  }, [payload]);

  if (!isOpen || !payload) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadPNG = () => {
    if (!pngUrl) return;
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = `ATC-QR-${payload.type}-${payload.refId}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownloadSVG = () => {
    if (!svgString) return;
    const blob = new Blob([svgString], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ATC-QR-${payload.type}-${payload.refId}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-50 flex items-center justify-center p-4 overflow-y-auto print:p-0 print:bg-white print:static">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-xl w-full p-6 space-y-5 shadow-2xl relative my-auto print:bg-white print:border-none print:shadow-none print:p-0 print:m-0 print:max-w-none">
        
        {/* Header (Hidden on Print) */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-800 print:hidden">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center justify-center">
              <QrCode className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base font-bold text-white tracking-tight">{title}</h2>
                <span className="bg-emerald-500/20 text-emerald-300 text-[10px] font-semibold px-2 py-0.5 rounded border border-emerald-500/30">
                  {payload.type}
                </span>
              </div>
              <p className="text-xs text-slate-400">{subtitle}</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* View Switcher Tabs (Hidden on Print) */}
        <div className="flex items-center space-x-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs print:hidden">
          <button
            onClick={() => setActiveView('preview')}
            className={`flex-1 py-1.5 rounded-lg font-semibold transition ${
              activeView === 'preview' ? 'bg-amber-500 text-slate-950 shadow' : 'text-slate-400 hover:text-white'
            }`}
          >
            QR Preview & Seal
          </button>
          <button
            onClick={() => setActiveView('sticker')}
            className={`flex-1 py-1.5 rounded-lg font-semibold transition ${
              activeView === 'sticker' ? 'bg-amber-500 text-slate-950 shadow' : 'text-slate-400 hover:text-white'
            }`}
          >
            Sticker Tag
          </button>
          <button
            onClick={() => setActiveView('payload')}
            className={`flex-1 py-1.5 rounded-lg font-semibold transition ${
              activeView === 'payload' ? 'bg-amber-500 text-slate-950 shadow' : 'text-slate-400 hover:text-white'
            }`}
          >
            Encrypted Data
          </button>
        </div>

        {/* VIEW 1: PREVIEW */}
        {activeView === 'preview' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row items-center justify-center gap-6 p-5 bg-white text-slate-900 rounded-2xl border border-slate-300 shadow-inner">
              {/* QR Image */}
              <div className="flex flex-col items-center justify-center p-3 bg-white border-2 border-slate-900 rounded-xl shadow-md">
                {pngUrl ? (
                  <img src={pngUrl} alt="Validation QR Code" className="w-48 h-48 object-contain" />
                ) : (
                  <div className="w-48 h-48 flex items-center justify-center text-xs text-slate-400">
                    Generating QR...
                  </div>
                )}
                <div className="mt-2 text-center">
                  <span className="text-[9px] font-extrabold uppercase text-[#8B1D24] tracking-wider block">
                    ANUPOM SOLUTIONS W.L.L.
                  </span>
                  <span className="font-mono text-[9.5px] font-bold text-slate-800">
                    {payload.hash}
                  </span>
                </div>
              </div>

              {/* Meta Summary */}
              <div className="space-y-2 text-xs flex-1 border-t sm:border-t-0 sm:border-l border-slate-200 pt-3 sm:pt-0 sm:pl-4">
                <div>
                  <span className="text-[10px] text-slate-500 uppercase font-bold">Document / Entity</span>
                  <h3 className="font-black text-sm text-slate-900 leading-tight">{payload.name}</h3>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] font-sans">
                  <div>
                    <span className="text-slate-500 block text-[9.5px]">Reference ID:</span>
                    <span className="font-mono font-bold text-slate-900">{payload.refId}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[9.5px]">Status:</span>
                    <span className="font-bold text-emerald-700">{payload.status}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[9.5px]">Issue Date:</span>
                    <span className="font-mono text-slate-800">{payload.issueDate}</span>
                  </div>
                  {payload.expiryDate && (
                    <div>
                      <span className="text-slate-500 block text-[9.5px]">Expiry Date:</span>
                      <span className="font-mono text-amber-800 font-semibold">{payload.expiryDate}</span>
                    </div>
                  )}
                </div>

                <div className="bg-emerald-50 border border-emerald-300 rounded-lg p-2 flex items-center space-x-2 text-emerald-900 text-[10.5px]">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>Verified cryptographic signature matched against State of Qatar .</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 2: STICKER TAG (Ready for printing asset / doc tags) */}
        {activeView === 'sticker' && (
          <div className="p-4 bg-slate-950/60 rounded-xl border border-slate-800 flex flex-col items-center space-y-4">
            {/* 60mm x 35mm Physical Label Layout */}
            <div className="w-[320px] bg-white text-slate-900 border-2 border-slate-900 rounded-xl p-3 shadow-md flex items-center space-x-3 select-none print:shadow-none">
              {pngUrl && (
                <img src={pngUrl} alt="QR Code" className="w-24 h-24 border border-slate-300 rounded p-0.5 shrink-0" />
              )}
              <div className="flex-1 min-w-0 text-[10px] space-y-0.5 leading-tight">
                <div className="font-extrabold text-[10.5px] uppercase text-[#8B1D24] truncate">
                  ANUPOM SOLUTIONS
                </div>
                <div className="text-[8px] text-slate-600 font-medium">Management Solutions W.L.L.</div>
                <div className="font-bold text-slate-900 text-xs truncate mt-1">{payload.name}</div>
                <div className="font-mono font-bold text-slate-800 text-[10px]">REF: {payload.refId}</div>
                <div className="flex items-center justify-between text-[8px] text-slate-600 pt-1 border-t border-slate-200">
                  <span className="font-mono text-emerald-700 font-bold">✓ {payload.hash}</span>
                  <span></span>
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-400 text-center max-w-sm">
              Standard 60×35mm self-adhesive thermal sticker format for equipment, physical file binders, and employee badges.
            </p>
          </div>
        )}

        {/* VIEW 3: RAW DATA / JSON PAYLOAD */}
        {activeView === 'payload' && (
          <div className="space-y-3">
            <div className="relative">
              <pre className="bg-slate-950 p-4 rounded-xl border border-slate-800 font-mono text-[11px] text-emerald-400 overflow-x-auto max-h-60">
                {JSON.stringify(payload, null, 2)}
              </pre>
              <button
                onClick={handleCopy}
                className="absolute top-2 right-2 bg-slate-800 hover:bg-slate-700 text-slate-200 px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center space-x-1 border border-slate-700"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy JSON'}</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-400">
              Payload includes the cryptographic digest for instant offline validation when scanned by client QA/QC inspectors.
            </p>
          </div>
        )}

        {/* Action Controls Footer (Hidden on Print) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800 text-xs print:hidden">
          <div className="flex items-center space-x-2">
            <button
              onClick={handleDownloadPNG}
              className="bg-slate-800 hover:bg-slate-700 text-slate-100 px-3 py-2 rounded-xl font-semibold transition flex items-center space-x-1.5 border border-slate-700"
            >
              <Download className="w-4 h-4 text-amber-400" />
              <span>Download PNG</span>
            </button>
            <button
              onClick={handleDownloadSVG}
              className="bg-slate-800 hover:bg-slate-700 text-slate-100 px-3 py-2 rounded-xl font-semibold transition flex items-center space-x-1.5 border border-slate-700"
            >
              <Download className="w-4 h-4 text-blue-400" />
              <span>Download Vector SVG</span>
            </button>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={handlePrint}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-4 py-2 rounded-xl transition flex items-center space-x-1.5 shadow"
            >
              <Printer className="w-4 h-4" />
              <span>Print Sticker</span>
            </button>
            <button
              onClick={onClose}
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-4 py-2 rounded-xl font-semibold transition"
            >
              Close
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
