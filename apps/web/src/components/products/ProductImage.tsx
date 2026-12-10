import { useEffect, useState } from "react";
import { getAccessToken } from "../../services/api";
import "./ProductImage.css";

interface ProductImageProps {
  imageUrl?: string | null;
  name: string;
  className?: string;
}

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  "http://localhost:4000"
).replace(/\/+$/, "");

export default function ProductImage({
  imageUrl,
  name,
  className = "",
}: ProductImageProps) {
  const [source, setSource] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;

    setSource(null);
    setFailed(false);

    if (!imageUrl) return;

    const match = imageUrl.match(
      /^\/uploads\/products\/([a-f0-9-]{36}\.webp)$/i
    );

    if (!match) {
      setFailed(true);
      return;
    }

    const token = getAccessToken();

    if (!token) {
      setFailed(true);
      return;
    }

    fetch(
      `${API_BASE_URL}/api/products/images/${match[1]}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
        cache: "no-store",
      }
    )
      .then(async (response) => {
        if (!response.ok) {
          throw new Error("Image unavailable");
        }

        const blob = await response.blob();

        if (controller.signal.aborted) return;

        objectUrl = URL.createObjectURL(blob);
        setSource(objectUrl);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFailed(true);
        }
      });

    return () => {
      controller.abort();

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [imageUrl]);

  return (
    <div className={`sd-product-image ${className}`}>
      {source && !failed ? (
        <img
          src={source}
          alt={name}
          draggable={false}
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="sd-product-image-placeholder">
          <svg
            width="42"
            height="42"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 3 3 8v8l9 5 9-5V8l-9-5Z" />
            <path d="m3 8 9 5 9-5M12 13v8M7.5 5.5l9 5" />
          </svg>
          <span>{name.charAt(0).toUpperCase()}</span>
        </div>
      )}
    </div>
  );
}