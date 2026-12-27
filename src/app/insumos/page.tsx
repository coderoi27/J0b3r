"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { JoberLogo } from "@/components/JoberLogo";
import { StoresMap } from "@/components/StoresMap";
import { getBackendClient } from "@/lib/backend";

interface ProductCategory {
  id: string;
  slug: string;
  name: string;
}

interface GlobalProduct {
  id: string;
  category_id: string;
  slug: string;
  name: string;
  keywords: string;
  description: string;
}

interface StoreRow {
  id: string;
  name: string;
  store_type: string;
  description: string;
  address: string;
  colonia: string;
  alcaldia: string;
  city: string;
  phone: string | null;
  hours_text: string;
  lat: number | null;
  lng: number | null;
  avg_rating: number;
  rating_count: number;
  source?: string;
  is_claimed?: boolean;
}

interface StoreProductRow {
  id: string;
  store_id: string;
  global_product_id: string | null;
  category_id: string;
  name: string;
  condition: "NUEVO" | "SEGUNDA_MANO";
  price: number;
  stock_qty: number;
}

const STORE_TYPE_LABELS: Record<string, string> = {
  TLAPALERIA: "Tlapalería",
  ELECTRICA: "Eléctrica",
  CONSTRUCCION: "Construcción",
  COMPUTO_PARTES: "Cómputo y partes",
  FERRETERIA: "Ferretería",
  OTRO: "Refacciones",
};

const QUICK_SEARCHES = [
  "manguera flexible para gas",
  "tapa para sartén eléctrico",
  "SSD 1TB",
  "pastilla termomagnética",
  "codo de cobre",
  "RAM DDR4",
];

export default function InsumosPage() {
  const [mode, setMode] = useState<"productos" | "tiendas">("productos");
  const [viewMode, setViewMode] = useState<"lista" | "mapa">("lista");
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [conditionFilter, setConditionFilter] = useState<
    "ALL" | "NUEVO" | "SEGUNDA_MANO"
  >("ALL");
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [globalProducts, setGlobalProducts] = useState<GlobalProduct[]>([]);
  const [stores, setStores] = useState<StoreRow[]>([]);
  const [storeProducts, setStoreProducts] = useState<StoreProductRow[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [claimFor, setClaimFor] = useState<string | null>(null);
  const [claimProof, setClaimProof] = useState("");
  const [reviewFor, setReviewFor] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const backend = getBackendClient();
      const [catsRes, gpRes, storesRes, spRes, sessionRes] = await Promise.all([
        backend
          .from("global_product_categories")
          .select("id, slug, name")
          .order("sort_order"),
        backend
          .from("global_products")
          .select("id, category_id, slug, name, keywords, description")
          .order("name"),
        backend
          .from("stores")
          .select(
            "id, name, store_type, description, address, colonia, alcaldia, city, phone, hours_text, lat, lng, avg_rating, rating_count, source, is_claimed",
          )
          .order("name"),
        backend
          .from("store_products")
          .select(
            "id, store_id, global_product_id, category_id, name, condition, price, stock_qty",
          )
          .eq("is_available", true)
          .order("price"),
        backend.auth.getSession(),
      ]);

      setCategories((catsRes.data ?? []) as ProductCategory[]);
      setGlobalProducts((gpRes.data ?? []) as GlobalProduct[]);
      setStores((storesRes.data ?? []) as StoreRow[]);
      setStoreProducts((spRes.data ?? []) as StoreProductRow[]);

      const uid = sessionRes.data?.session?.user?.id ?? null;
      setUserId(uid);
      if (uid) {
        const { data: favs } = await backend
          .from("favorite_stores")
          .select("store_id")
          .eq("user_id", uid);
        setFavoriteIds(
          ((favs ?? []) as { store_id: string }[]).map((f) => f.store_id),
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const storeById = useMemo(() => {
    const map: Record<string, StoreRow> = {};
    for (const s of stores) map[s.id] = s;
    return map;
  }, [stores]);

  const globalById = useMemo(() => {
    const map: Record<string, GlobalProduct> = {};
    for (const g of globalProducts) map[g.id] = g;
    return map;
  }, [globalProducts]);

  const filteredOffers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return storeProducts.filter((sp) => {
      if (selectedCategory !== "ALL" && sp.category_id !== selectedCategory) {
        return false;
      }
      if (conditionFilter !== "ALL" && sp.condition !== conditionFilter) {
        return false;
      }
      if (!q) return true;
      const gp = sp.global_product_id ? globalById[sp.global_product_id] : null;
      const st = storeById[sp.store_id];
      const haystack = [
        sp.name,
        gp?.name ?? "",
        gp?.keywords ?? "",
        st?.name ?? "",
        st?.colonia ?? "",
        st?.alcaldia ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [storeProducts, selectedCategory, conditionFilter, query, globalById, storeById]);

  const filteredStores = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stores.filter((s) => {
      if (!q) return true;
      const haystack = [
        s.name,
        s.description,
        s.colonia,
        s.alcaldia,
        STORE_TYPE_LABELS[s.store_type] ?? s.store_type,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [stores, query]);

  // Para el mapa: si estamos en modo producto, mostrar pins de tiendas que sí venden las ofertas filtradas.
  const mapStores = useMemo(() => {
    if (mode === "tiendas") return filteredStores;
    const ids = new Set(filteredOffers.map((sp) => sp.store_id));
    return stores.filter((s) => ids.has(s.id));
  }, [mode, filteredStores, filteredOffers, stores]);

  async function toggleFavorite(storeId: string) {
    if (!userId) {
      setNotice("Inicia sesión para guardar tiendas favoritas.");
      return;
    }
    const backend = getBackendClient();
    const isFav = favoriteIds.includes(storeId);
    if (isFav) {
      await backend
        .from("favorite_stores")
        .delete()
        .eq("user_id", userId)
        .eq("store_id", storeId);
      setFavoriteIds((prev) => prev.filter((id) => id !== storeId));
    } else {
      await backend
        .from("favorite_stores")
        .insert({ user_id: userId, store_id: storeId });
      setFavoriteIds((prev) => [...prev, storeId]);
    }
  }

  async function submitClaim(e: React.FormEvent, storeId: string) {
    e.preventDefault();
    if (!userId) {
      setNotice("Inicia sesión para reclamar una tienda.");
      return;
    }
    const backend = getBackendClient();
    const { error } = await backend.from("store_claim_requests").insert({
      store_id: storeId,
      requester_id: userId,
      business_proof: claimProof.trim(),
      status: "PENDING",
    });
    if (error) {
      setNotice(`Error: ${error.message}`);
      return;
    }
    setClaimFor(null);
    setClaimProof("");
    setNotice("Solicitud de reclamación enviada. Admin la revisará pronto.");
  }

  async function submitStoreReview(e: React.FormEvent, storeId: string) {
    e.preventDefault();
    if (!userId) {
      setNotice("Inicia sesión para reseñar una tienda.");
      return;
    }
    const backend = getBackendClient();
    const { error } = await backend.from("store_reviews").insert({
      store_id: storeId,
      author_id: userId,
      rating: reviewRating,
      comment: reviewComment.trim(),
    });
    if (error) {
      setNotice(`Error: ${error.message}`);
      return;
    }
    setReviewFor(null);
    setReviewComment("");
    setNotice("¡Gracias! Tu reseña de tienda fue guardada.");
    await load();
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" aria-label="Inicio Jober">
              <JoberLogo height={28} />
            </Link>
            <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent)]">
              Insumos
            </span>
          </div>
          <nav className="flex items-center gap-4 text-xs sm:text-sm font-medium">
            <Link href="/solicitante" className="text-[var(--text-muted)] hover:text-[var(--text)]">
              Solicitante
            </Link>
            <Link href="/catalogo" className="text-[var(--text-muted)] hover:text-[var(--text)]">
              Servicios
            </Link>
            <Link href="/" className="font-semibold text-[var(--accent)] hover:underline">
              ← Inicio
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-3xl font-bold tracking-tight">
                Tiendas y refacciones cerca de ti
              </h1>
              <p className="max-w-2xl text-sm text-[var(--text-muted)] mt-1">
                Encuentra qué tlapalería, eléctrica o tienda vende la pieza que
                necesitas — nueva o de segunda mano — en lista o mapa.
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
              <button
                type="button"
                onClick={() => setViewMode("lista")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  viewMode === "lista"
                    ? "bg-[var(--accent)] text-white"
                    : "text-[var(--text-muted)]"
                }`}
              >
                Lista
              </button>
              <button
                type="button"
                onClick={() => setViewMode("mapa")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  viewMode === "mapa"
                    ? "bg-[var(--accent)] text-white"
                    : "text-[var(--text-muted)]"
                }`}
              >
                Mapa ({mapStores.length})
              </button>
            </div>
          </div>

          {notice && (
            <div className="rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-4 py-2 text-xs font-medium text-[var(--accent)]">
              {notice}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ej. manguera flexible para gas, tapa para sartén, SSD 1TB..."
              className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
            />
            <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
              <button
                type="button"
                onClick={() => setMode("productos")}
                className={`rounded-lg px-4 py-1.5 text-xs font-semibold cursor-pointer ${
                  mode === "productos"
                    ? "bg-[var(--accent)] text-white"
                    : "text-[var(--text-muted)]"
                }`}
              >
                Por producto ({filteredOffers.length})
              </button>
              <button
                type="button"
                onClick={() => setMode("tiendas")}
                className={`rounded-lg px-4 py-1.5 text-xs font-semibold cursor-pointer ${
                  mode === "tiendas"
                    ? "bg-[var(--accent)] text-white"
                    : "text-[var(--text-muted)]"
                }`}
              >
                Por tienda ({filteredStores.length})
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {QUICK_SEARCHES.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => {
                  setQuery(term);
                  setMode("productos");
                }}
                className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-xs font-medium hover:border-[var(--accent)] hover:text-[var(--accent)] cursor-pointer"
              >
                {term}
              </button>
            ))}
          </div>

          {mode === "productos" && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
              >
                <option value="ALL">Todas las categorías</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={conditionFilter}
                onChange={(e) =>
                  setConditionFilter(
                    e.target.value as "ALL" | "NUEVO" | "SEGUNDA_MANO",
                  )
                }
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
              >
                <option value="ALL">Nuevo y segunda mano</option>
                <option value="NUEVO">Solo nuevos</option>
                <option value="SEGUNDA_MANO">Solo segunda mano</option>
              </select>
            </div>
          )}
        </section>

        {loading ? (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-10 text-center text-sm text-[var(--text-muted)]">
            Cargando catálogo global de productos y tiendas...
          </div>
        ) : viewMode === "mapa" ? (
          <StoresMap stores={mapStores} />
        ) : mode === "productos" ? (
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredOffers.length === 0 ? (
              <div className="col-span-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--text-muted)]">
                No se encontraron productos con ese filtro.
              </div>
            ) : (
              filteredOffers.map((sp) => {
                const st = storeById[sp.store_id];
                return (
                  <div
                    key={sp.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="text-sm font-semibold leading-snug">
                          {sp.name}
                        </h2>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            sp.condition === "NUEVO"
                              ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                              : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          }`}
                        >
                          {sp.condition === "NUEVO" ? "Nuevo" : "2da mano"}
                        </span>
                      </div>
                      <p className="text-lg font-bold text-[var(--accent)]">
                        ${Number(sp.price).toFixed(2)} MXN
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">
                        Stock disponible: <strong>{sp.stock_qty}</strong> pza(s)
                      </p>
                    </div>
                    {st && (
                      <div className="rounded-lg bg-[var(--surface-muted)] px-3 py-2 text-xs space-y-0.5">
                        <p className="font-semibold">{st.name}</p>
                        <p className="text-[var(--text-muted)]">
                          {st.colonia}, {st.alcaldia} · ★{" "}
                          {Number(st.avg_rating).toFixed(1)}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {st.hours_text}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </section>
        ) : (
          <section className="grid gap-4 sm:grid-cols-2">
            {filteredStores.map((st) => {
              const count = storeProducts.filter(
                (sp) => sp.store_id === st.id,
              ).length;
              const isFav = favoriteIds.includes(st.id);
              return (
                <div
                  key={st.id}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-semibold text-[var(--accent)]">
                          {STORE_TYPE_LABELS[st.store_type] ?? st.store_type}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            st.is_claimed
                              ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                              : "bg-[var(--surface-muted)] text-[var(--text-muted)]"
                          }`}
                        >
                          {st.is_claimed ? "Verificada" : "No reclamada"}
                        </span>
                      </div>
                      <h2 className="text-base font-bold mt-0.5">{st.name}</h2>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleFavorite(st.id)}
                        className="text-sm cursor-pointer"
                        title="Guardar en favoritos"
                      >
                        {isFav ? "♥" : "♡"}
                      </button>
                      <span className="rounded-md bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-semibold">
                        ★ {Number(st.avg_rating).toFixed(1)} ({st.rating_count})
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">
                    {st.description}
                  </p>
                  <p className="text-xs">
                    {st.address}, {st.colonia}, {st.alcaldia}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)] text-[11px]">
                    <span className="text-[var(--text-muted)]">
                      {st.hours_text} · <strong>{count}</strong> producto(s)
                    </span>
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          setReviewFor(reviewFor === st.id ? null : st.id)
                        }
                        className="font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                      >
                        Reseñar
                      </button>
                      {!st.is_claimed && (
                        <button
                          type="button"
                          onClick={() =>
                            setClaimFor(claimFor === st.id ? null : st.id)
                          }
                          className="font-semibold text-[var(--text)] hover:underline cursor-pointer"
                        >
                          Reclamar tienda
                        </button>
                      )}
                    </div>
                  </div>

                  {reviewFor === st.id && (
                    <form
                      onSubmit={(e) => submitStoreReview(e, st.id)}
                      className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">Calificar tienda</span>
                        <div className="flex gap-1">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setReviewRating(n)}
                              className={`cursor-pointer ${
                                n <= reviewRating
                                  ? "text-amber-500"
                                  : "text-[var(--border)]"
                              }`}
                            >
                              ★
                            </button>
                          ))}
                        </div>
                      </div>
                      <input
                        value={reviewComment}
                        onChange={(e) => setReviewComment(e.target.value)}
                        placeholder="¿Qué tal atención y surtido?"
                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-[var(--accent)] px-3 py-1 font-semibold text-white cursor-pointer"
                      >
                        Enviar reseña
                      </button>
                    </form>
                  )}

                  {claimFor === st.id && (
                    <form
                      onSubmit={(e) => submitClaim(e, st.id)}
                      className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2 text-xs"
                    >
                      <p className="font-semibold">
                        ¿Eres dueño de {st.name}?
                      </p>
                      <input
                        required
                        value={claimProof}
                        onChange={(e) => setClaimProof(e.target.value)}
                        placeholder="Teléfono del negocio o comprobante/referencia"
                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-[var(--accent)] px-3 py-1 font-semibold text-white cursor-pointer"
                      >
                        Enviar solicitud de reclamo
                      </button>
                    </form>
                  )}
                </div>
              );
            })}
          </section>
        )}
      </main>
    </div>
  );
}
