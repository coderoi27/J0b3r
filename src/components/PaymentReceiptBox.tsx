"use client";

import { useCallback, useEffect, useState } from "react";
import { getBackendClient } from "@/lib/backend";

interface ReceiptRow {
  id: string;
  amount: number;
  method: string;
  reference: string | null;
  status: string;
  jober_confirmed_at: string | null;
}

interface PaymentReceiptBoxProps {
  requestId: string;
  role: "REQUESTER" | "JOBER";
  payerId: string;
  payeeId: string;
  defaultAmount?: number;
}

export function PaymentReceiptBox({
  requestId,
  role,
  payerId,
  payeeId,
  defaultAmount = 0,
}: PaymentReceiptBoxProps) {
  const [receipt, setReceipt] = useState<ReceiptRow | null>(null);
  const [amount, setAmount] = useState(
    defaultAmount > 0 ? String(defaultAmount) : "",
  );
  const [method, setMethod] = useState<"TRANSFER" | "CASH">("TRANSFER");
  const [reference, setReference] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReceipt = useCallback(async () => {
    try {
      const backend = getBackendClient();
      const { data } = await backend
        .from("payment_receipts")
        .select("id, amount, method, reference, status, jober_confirmed_at")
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const backend = getBackendClient();
      const { error: err } = await backend.from("payment_receipts").insert({
        request_id: requestId,
        payer_id: payerId,
        payee_id: payeeId,
        amount: Number(amount),
        method,
        reference: reference.trim() || null,
        status: "SUBMITTED",
      });
      if (err) {
        setError(err.message);
        return;
      }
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
      const { error: err } = await backend
        .from("payment_receipts")
        .update({
          status: "CONFIRMED",
          jober_confirmed_at: new Date().toISOString(),
        })
        .eq("id", receipt.id);
      if (err) {
        setError(err.message);
        return;
      }
      await loadReceipt();
    } finally {
      setSaving(false);
    }
  }

  if (loading) return null;

  if (receipt) {
    return (
      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-xs space-y-1.5">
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
            Referencia / folio: <span className="font-mono">{receipt.reference}</span>
          </p>
        )}
        {role === "JOBER" && receipt.status === "SUBMITTED" && (
          <button
            type="button"
            onClick={handleConfirm}
            disabled={saving}
            className="mt-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
          >
            {saving ? "Confirmando..." : "Confirmar recepción del pago"}
          </button>
        )}
        {error && (
          <p className="text-xs text-red-600 dark:text-red-300">{error}</p>
        )}
      </div>
    );
  }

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
      <p className="text-xs font-semibold">Enviar comprobante de pago</p>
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
        placeholder="Folio / referencia o nota (ej. SPEI-849201)"
        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
      />
      {error && (
        <p className="text-xs text-red-600 dark:text-red-300">{error}</p>
      )}
      <button
        type="submit"
        disabled={saving}
        className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
      >
        {saving ? "Enviando..." : "Registrar comprobante"}
      </button>
    </form>
  );
}
