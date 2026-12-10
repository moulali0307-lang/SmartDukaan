import InventoryExport from "./InventoryExport";
import StockHistory from "./StockHistory";
import InventoryStockTable from "./InventoryStockTable";
import { useEffect, useState } from "react";
import {
  Package,
  Wallet,
  TriangleAlert,
  PackageX,
  PackageCheck,
  RefreshCw,
} from "lucide-react";

import { apiRequest } from "../services/api";
import "./Inventory.css";
import "./PremiumInventory.css";

interface InventoryOverview {
  totalProducts: number;
  totalStockValue: string;
  lowStock: number;
  outOfStock: number;
  inStock: number;
}

interface InventoryResponse {
  success: boolean;
  data: InventoryOverview;
}

export default function Inventory() {
  const [data, setData] =
    useState<InventoryOverview | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError("");
    setData(null);

    apiRequest<InventoryResponse>(
      "/api/inventory/overview"
    )
      .then((response) => {
        if (active) setData(response.data);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load inventory"
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refresh]);

  const cards = [
    {
      title: "Total Products",
      value: data?.totalProducts,
      icon: Package,
      color: "blue",
      description: "Active products",
    },
    {
      title: "Stock Value",
      value: data
        ? Number(data.totalStockValue).toLocaleString(
            "en-IN",
            {
              style: "currency",
              currency: "INR",
            }
          )
        : undefined,
      icon: Wallet,
      color: "purple",
      description: "Based on purchase price",
    },
    {
      title: "In Stock",
      value: data?.inStock,
      icon: PackageCheck,
      color: "green",
      description: "Healthy stock levels",
    },
    {
      title: "Low Stock",
      value: data?.lowStock,
      icon: TriangleAlert,
      color: "orange",
      description: "Needs restocking",
    },
    {
      title: "Out of Stock",
      value: data?.outOfStock,
      icon: PackageX,
      color: "red",
      description: "Unavailable products",
    },
  ];

  return (
    <section className="sd-inventory">
      <div className="sd-inventory-heading">
        <div>
          <h2>Inventory Management</h2>
          <p>
            Monitor stock levels and inventory value.
          </p>
        </div>

        <div className="sd-inventory-header-actions"><InventoryExport /><button
          className="sd-inventory-refresh"
          disabled={loading}
          onClick={() => setRefresh((n) => n + 1)}
        >
          <RefreshCw size={17} />
          Refresh
        </button></div>
      </div>

      {loading && (
        <p role="status">Loading inventory...</p>
      )}

      {error && (
        <div className="sd-inventory-error" role="alert">
          {error}
        </div>
      )}

      <div className="sd-inventory-grid">
        {cards.map((card) => {
          const Icon = card.icon;

          return (
            <article
              key={card.title}
              className={`sd-inventory-card ${card.color}`}
            >
              <div className="sd-inventory-icon">
                <Icon size={24} />
              </div>

              <span>{card.title}</span>
              <strong>{card.value ?? "--"}</strong>
              <small>{card.description}</small>
            </article>
          );
        })}
      </div>

      <InventoryStockTable refresh={refresh} onStockChanged={() => setRefresh((n) => n + 1)} />
      <StockHistory refresh={refresh} />
    </section>
  );
}