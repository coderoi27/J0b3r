"use client";

import { useCallback, useEffect, useState } from "react";
import { getBackendClient } from "@/lib/backend";

interface ReceiptRow {
  id: string;
  amount: number;
  method: string;
  reference: string | null;
  receipt_key: string | null;
  status: string;
  payer_confirmed_at: string | null;
  jober_confirmed_at: string | null;
}

interface PaymentReceiptBoxProps {
  requestId: string;
  role: "REQUESTER" | "JOBER";
  requestStatus: string;
  defaultAmount?: number;
  onConfirmed: () => Promise<void> | void;
}

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxWidth = 900;
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.72));
      };
      img.onerror = () => reject(new Error("No se pudo leer la imagen."));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error("Error al abrir el archivo."));
    reader.readAsDataURL(file);
  });
}

export function PaymentReceiptBox({
  requestId,
  role,
  requestStatus,
  defaultAmount = 0,
  onConfirmed,
}: PaymentReceiptBoxProps) {
  const [receipt, setReceipt] = useState<ReceiptRow | null>(null);
  const [amount, setAmount] = useState(
    defaultAmount > 0 ? String(defaultAmount) : "",
  );
  const [method, setMethod] = useState<"TRANSFER" | "CASH">("TRANSFER");
  const [reference, setReference] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReceipt = useCallback(async () => {
    try {
      const backend = getBackendClient();
      const { data } = await backend
        .from("payment_receipts")
        .select(
          "id, amount, method, reference, receipt_key, status, payer_confirmed_at, jober_confirmed_at",
        )
        .eq("request_id", requestId)
        .maybeSingle();
      setReceipt((data ?? null) as ReceiptRow | null);
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => {
    loadReceipt();
  }, [loadReceipt]);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    if (!file.type.startsWith("image/")) {
      setError("Sube una imagen (JPG, PNG o WebP) del comprobante.");
      return;
    }
    try {
      const compressed = await compressImageToDataUrl(file);
      setImageDataUrl(compressed);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo procesar la imagen.",
      );
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const backend = getBackendClient();
      const { error: err } = await backend.rpc("confirm_payment", {
        p_request_id: requestId,
        p_amount: Number(amount),
        p_method: method,
        p_reference: reference.trim() || null,
        p_receipt_key: imageDataUrl,
      });
      if (err) {
        setError(err.message);
        return;
      }
      await onConfirmed();
      await loadReceipt();
    } finally {
      setSaving(false);
    }
  }

  async function handleAttachImageToExisting() {
    if (!receipt || !imageDataUrl) return;
    setSaving(true);
    setError(null);
    try {
      const backend = getBackendClient();
      const { error: err } = await backend
        .from("payment_receipts")
        .update({ receipt_key: imageDataUrl })
        .eq("id", receipt.id);
      if (err) {
        setError(err.message);
        return;
      }
      setImageDataUrl(null);
      await loadReceipt();
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirm() {
    if (!receipt) return;
    setSaving(true);
    setError(null);
    try {
      const backend = getBackendClient();
      const { error: err } = await backend.rpc("confirm_payment", {
        p_request_id: requestId,
      });
      if (err) {
        setError(err.message);
        return;
      }
      await onConfirmed();
      await loadReceipt();
    } finally {
      setSaving(false);
    }
  }

  if (loading) return null;

  if (receipt) {
    const hasImage =
      typeof receipt.receipt_key === "string" &&
      receipt.receipt_key.startsWith("data:image/");

    const myConfirmation =
      role === "JOBER" ? receipt.jober_confirmed_at : receipt.payer_confirmed_at;

    return (
      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-xs space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="font-semibold">
            Comprobante: ${Number(receipt.amount).toFixed(2)} MXN (
            {receipt.method === "TRANSFER" ? "Transferencia" : "Efectivo"})
          </p>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              receipt.status === "CONFIRMED"
                ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
            }`}
          >
            {receipt.status === "CONFIRMED"
              ? "Pago confirmado"
              : "Por confirmar"}
          </span>
        </div>

        {receipt.reference && (
          <p className="text-[var(--text-muted)]">
            Referencia / folio:{" "}
            <span className="font-mono">{receipt.reference}</span>
          </p>
        )}

        {hasImage && (
          <a
            href={receipt.receipt_key!}
            target="_blank"
            rel="noreferrer"
            className="block"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={receipt.receipt_key!}
              alt="Comprobante de pago"
              className="max-h-52 w-auto rounded-lg border border-[var(--border)] object-contain bg-[var(--surface)]"
            />
          </a>
        )}

        {role === "REQUESTER" && !hasImage && (
          <div className="space-y-2 pt-1">
            <label className="block text-[11px] font-medium text-[var(--text-muted)]">
              Adjuntar imagen del comprobante:
            </label>
            <input
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="block w-full text-[11px] file:mr-2 file:rounded-md file:border-0 file:bg-[var(--accent-soft)] file:px-2.5 file:py-1 file:text-[11px] file:font-semibold file:text-[var(--accent)]"
            />
            {imageDataUrl && (
              <button
                type="button"
                onClick={handleAttachImageToExisting}
                disabled={saving}
                className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                {saving ? "Subiendo..." : "Guardar imagen"}
              </button>
            )}
          </div>
        )}

        {requestStatus === "PENDING_PAYMENT" && !myConfirmation && (
          <button
            type="button"
            onClick={handleConfirm}
            disabled={saving}
            className="mt-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
          >
            {saving
              ? "Confirmando..."
              : role === "JOBER"
                ? "Confirmar recepción del pago"
                : "Confirmar que ya pagué"}
          </button>
        )}

        {requestStatus === "PENDING_PAYMENT" && myConfirmation && (
          <p className="text-[var(--text-muted)]">
            Ya confirmaste tu parte. El trabajo se cierra cuando confirme la
            otra persona.
          </p>
        )}

        {error && (
          <p className="text-xs text-red-600 dark:text-red-300">{error}</p>
        )}
      </div>
    );
  }

  if (requestStatus !== "PENDING_PAYMENT") return null;

  if (role !== "REQUESTER") {
    return (
      <div className="rounded-lg border border-dashed border-[var(--border)] px-3 py-2 text-xs text-[var(--text-muted)]">
        Aún no hay comprobante de pago enviado por el Solicitante.
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2.5"
    >
      <p className="text-xs font-semibold">Registrar y confirmar mi pago</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          type="number"
          min="0"
          step="0.01"
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Monto MXN"
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
        />
        <select
          value={method}
          onChange={(e) => setMethod(e.target.value as "TRANSFER" | "CASH")}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
        >
          <option value="TRANSFER">Transferencia (SPEI)</option>
          <option value="CASH">Efectivo</option>
        </select>
      </div>
      <input
        value={reference}
        onChange={(e) => setReference(e.target.value)}
        placeholder="Folio / referencia o nota (ej. BBVA-2026-12-27)"
        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
      />
      <div className="space-y-1">
        <label className="block text-[11px] font-medium text-[var(--text-muted)]">
          Foto o captura del comprobante
        </label>
        <input
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="block w-full text-[11px] file:mr-2 file:rounded-md file:border-0 file:bg-[var(--accent-soft)] file:px-2.5 file:py-1 file:text-[11px] file:font-semibold file:text-[var(--accent)]"
        />
        {imageDataUrl && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={imageDataUrl}
            alt="Vista previa del comprobante"
            className="mt-1 max-h-40 rounded-lg border border-[var(--border)] object-contain"
          />
        )}
      </div>
      {error && (
        <p className="text-xs text-red-600 dark:text-red-300">{error}</p>
      )}
      <button
        type="submit"
        disabled={saving}
        className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
      >
        {saving ? "Enviando..." : "Registrar pago"}
      </button>
    </form>
  );
}
