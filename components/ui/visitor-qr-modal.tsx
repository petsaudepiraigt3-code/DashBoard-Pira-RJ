"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Modal } from "@/components/ui/modal";
import { Check, Copy, Download, Eye, Info, QrCode } from "lucide-react";

interface VisitorQrModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function VisitorQrModal({ isOpen, onClose }: VisitorQrModalProps) {
  const [customUrl, setCustomUrl] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);

  const defaultUrl =
    typeof window !== "undefined" ? `${window.location.origin}/visitante` : "";
  const targetUrl = customUrl !== null ? customUrl : defaultUrl;

  useEffect(() => {
    if (!isOpen || !targetUrl.trim()) return;
    let active = true;

    QRCode.toDataURL(targetUrl.trim(), {
      width: 320,
      margin: 2,
      errorCorrectionLevel: "M",
      color: {
        dark: "#09090b",
        light: "#ffffff",
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl("");
      });

    return () => {
      active = false;
    };
  }, [isOpen, targetUrl]);

  const isLocalhost =
    targetUrl.includes("localhost") || targetUrl.includes("127.0.0.1");

  const handleCopy = async () => {
    if (!targetUrl.trim()) return;
    try {
      await navigator.clipboard.writeText(targetUrl.trim());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignorar falha de clipboard em contexto sem permissão
    }
  };

  const handleDownloadPng = () => {
    if (!qrDataUrl) return;
    const link = document.createElement("a");
    link.href = qrDataUrl;
    link.download = "qrcode-acesso-visitante.png";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="QR Code — Acesso Direto Visitante"
      subtitle="Ao escanear, o usuário entra automaticamente na conta Visitante (somente leitura)."
    >
      <div className="space-y-4">
        {/* Card do QR Code (sempre em fundo branco para leitura garantida pela câmera) */}
        <div className="flex flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-zinc-50 p-5 dark:border-zinc-800 dark:bg-zinc-950/60">
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
            {qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrDataUrl}
                alt="QR Code para acesso direto ao Modo Visitante"
                className="h-56 w-56 object-contain"
              />
            ) : (
              <div className="flex h-56 w-56 items-center justify-center text-zinc-400">
                <QrCode className="h-12 w-12 animate-pulse" />
              </div>
            )}
          </div>

          <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold text-amber-800 dark:bg-amber-950/80 dark:text-amber-300">
            <Eye className="h-3.5 w-3.5" />
            <span>Entrada automática em Modo Visitante (Somente Leitura)</span>
          </div>
        </div>

        {/* Campo de URL editável (útil para trocar localhost pelo domínio de produção ou IP da rede) */}
        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
            Link embutido no QR Code:
          </label>
          <input
            type="url"
            value={targetUrl}
            onChange={(e) => setCustomUrl(e.target.value)}
            placeholder="https://seu-dominio.gov.br/visitante"
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-blue-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
          />
          {isLocalhost && (
            <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50/70 p-2.5 text-[11px] text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300">
              <Info className="h-4 w-4 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
              <span>
                Para escanear pelo celular, substitua <code>localhost</code> pelo endereço publicado do sistema (ex.: <code>https://...</code>) ou pelo IP da sua rede local (ex.: <code>http://172.28.144.1:3000/visitante</code>).
              </span>
            </div>
          )}
        </div>

        {/* Botões de Ação */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Link Copiado!</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copiar Link</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={!qrDataUrl}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Baixar QR Code (PNG)</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
