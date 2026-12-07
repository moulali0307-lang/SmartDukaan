import { useEffect, useState } from "react";
import {
  ClipboardList,
  Clock,
  CircleCheck,
  CircleX
} from "lucide-react";

import { apiRequest } from "../services/api";

interface Props {
  storeId: string;
  refresh: number;
}

interface Summary {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
}

interface ListResponse {
  success: boolean;
  data: {
    pagination: {
      total: number;
    };
  };
}

export default function ProductRequestSummary({
  storeId,
  refresh
}: Props) {

  const [summary, setSummary] =
    useState<Summary | null>(null);

  const [loadedKey, setLoadedKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const key = `${storeId}:${refresh}`;

  useEffect(() => {

    let active = true;

    setSummary(null);
    setError("");
    setLoading(true);

    async function count(status: string) {

      const response = await apiRequest<ListResponse>(
        "/api/product-requests?status=" +
        status +
        "&page=1&limit=1"
      );

      const total = response.data?.pagination?.total;

      if (
        !response.success ||
        !Number.isInteger(total) ||
        total < 0
      ) {
        throw new Error("Invalid request count.");
      }

      return total;
    }

    async function load() {

      try {

        const [pending, approved, rejected] =
          await Promise.all([
            count("PENDING"),
            count("APPROVED"),
            count("REJECTED")
          ]);

        if (!active) return;

        setSummary({
          total: pending + approved + rejected,
          pending,
          approved,
          rejected
        });

        setLoadedKey(key);

      } catch {

        if (active) {
          setError("Unable to load request summary.");
        }

      } finally {

        if (active) setLoading(false);

      }
    }

    void load();

    return () => {
      active = false;
    };

  }, [key]);

  const visible =
    loadedKey === key ? summary : null;

  const cards = [
    {
      label: "Total Requests",
      value: visible?.total,
      icon: ClipboardList,
      color: "blue"
    },
    {
      label: "Pending Approval",
      value: visible?.pending,
      icon: Clock,
      color: "amber"
    },
    {
      label: "Approved",
      value: visible?.approved,
      icon: CircleCheck,
      color: "green"
    },
    {
      label: "Rejected",
      value: visible?.rejected,
      icon: CircleX,
      color: "red"
    }
  ];

  return (
    <>
      <div
        className="sd-pr-summary-grid"
        aria-busy={loading}
      >
        {cards.map(card => {

          const Icon = card.icon;

          return (
            <article
              key={card.label}
              className={
                "sd-pr-summary-card " + card.color
              }
            >
              <div className="sd-pr-summary-icon">
                <Icon size={24} />
              </div>

              <div>
                <small>{card.label}</small>

                <strong>
                  {card.value === undefined
                    ? "\u2014"
                    : card.value.toLocaleString()}
                </strong>
              </div>
            </article>
          );
        })}
      </div>

      {error && (
        <p className="sd-pr-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
