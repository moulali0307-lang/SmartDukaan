import { useRef, useState } from "react";
import { getAccessToken } from "../../services/api";
import ProductImage from "./ProductImage";
import "./ProductPhotoEditor.css";

interface Props {
  productId: string;
  name: string;
  imageUrl?: string | null;
  onChange: (imageUrl: string | null) => void;
}

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  "http://localhost:4000"
).replace(/\/+$/, "");

export default function ProductPhotoEditor({
  productId,
  name,
  imageUrl = null,
  onChange,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  async function savePhoto(file?: File) {
    if (busy) return;

    setMessage("");
    setFailed(false);

    if (file) {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        setFailed(true);
        setMessage("Select a JPG, PNG or WebP image.");
        return;
      }

      if (file.size > 5 * 1024 * 1024) {
        setFailed(true);
        setMessage("Maximum image size is 5 MB.");
        return;
      }
    }

    setBusy(true);

    try {
      const token = getAccessToken();

      if (!token) {
        throw new Error("Please log in again.");
      }

      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
      };

      let body: FormData | string;

      if (file) {
        const form = new FormData();
        form.append("image", file);
        body = form;
      } else {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify({ imageUrl: null });
      }

      const endpoint =
        `${API_BASE_URL}/api/products/${encodeURIComponent(productId)}/image`;

      const response = await fetch(
        file ? `${endpoint}/upload` : endpoint,
        {
          method: file ? "POST" : "PATCH",
          headers,
          body,
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Unable to save product photo."
        );
      }

      onChange(result.data.imageUrl ?? null);

      setMessage(
        file ? "Photo uploaded successfully." : "Photo removed."
      );
    } catch (error) {
      setFailed(true);
      setMessage(
        error instanceof Error
          ? error.message
          : "Something went wrong."
      );
    } finally {
      setBusy(false);

      if (inputRef.current) {
        inputRef.current.value = "";
      }
    }
  }

  return (
    <div className="sd-photo-editor">
      <div className="sd-photo-preview">
        <ProductImage imageUrl={imageUrl} name={name} />
      </div>

      <div className="sd-photo-details">
        <strong>Product Photo</strong>
        <p>JPG, PNG or WebP. Maximum 5 MB.</p>

        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void savePhoto(file);
          }}
        />

        <div className="sd-photo-actions">
          <button
            type="button"
            disabled={busy}
            className="sd-photo-upload"
            onClick={() => inputRef.current?.click()}
          >
            {busy
              ? "Processing..."
              : imageUrl
                ? "Change Photo"
                : "Upload Photo"}
          </button>

          {imageUrl && (
            <button
              type="button"
              disabled={busy}
              className="sd-photo-remove"
              onClick={() => {
                if (window.confirm("Remove this product photo?")) {
                  void savePhoto();
                }
              }}
            >
              Remove
            </button>
          )}
        </div>

        {message && (
          <p
            role="status"
            className={failed ? "sd-photo-error" : "sd-photo-success"}
          >
            {message}
          </p>
        )}
      </div>
    </div>
  );
}
