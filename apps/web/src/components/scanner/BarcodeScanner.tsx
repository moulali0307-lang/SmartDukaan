import { playScanFeedback } from "./scanFeedback";
import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import type { IScannerControls } from "@zxing/browser";
import { Camera, X } from "lucide-react";
import "./BarcodeScanner.css";

interface Props {
  onScan: (barcode: string) => void | Promise<void>;
  continuous?: boolean;
  onClose: () => void;
}

export default function BarcodeScanner({
  onScan,
  onClose,
  continuous = false,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const callbackRef = useRef(onScan);
  const processingRef = useRef(false);
  const lastBarcodeRef = useRef("");
  const pausedRef = useRef(false);

  const [processing, setProcessing] = useState(false);
  const [lastBarcode, setLastBarcode] = useState("");
  const [paused, setPaused] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [torchError, setTorchError] = useState("");
  const [torchBusy, setTorchBusy] = useState(false);
  const [cameraId, setCameraId] = useState("");
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);

  useEffect(() => {
    callbackRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    let disposed = false;
    let scanned = false;
    let controls: IScannerControls | undefined;

    const video = videoRef.current;

    function stopCamera() {
      controls?.stop();

      const stream = video?.srcObject;

      if (typeof MediaStream !== "undefined" && stream instanceof MediaStream) {
        stream.getTracks().forEach(track => track.stop());
      }

      if (video) {
        video.srcObject = null;
      }
    }

    async function startCamera() {
      setTorchSupported(false);
      setTorchEnabled(false);
      setTorchError("");
      setLoading(true);
      setError("");

      try {
        if (!window.isSecureContext) {
          throw new Error(
            "Camera requires HTTPS or localhost."
          );
        }

        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error(
            "Camera is unavailable in this browser."
          );
        }

        if (!video) {
          throw new Error("Camera preview unavailable.");
        }

        const reader = new BrowserMultiFormatReader();

        controls = await reader.decodeFromConstraints(
          {
            audio: false,
            video: {
              ...(cameraId
                ? { deviceId: { exact: cameraId } }
                : { facingMode: { ideal: "environment" } }),
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
          },
          video,
          (result, _error, scannerControls) => {
            if (disposed) {
              scannerControls.stop();
              return;
            }

            if (
              !result ||
              scanned ||
              processingRef.current ||
              pausedRef.current
            ) return;

            const barcode = result.getText().trim();

            if (!barcode) return;

            if (!continuous) {
              scanned = true;
              playScanFeedback();
              scannerControls.stop();
              void callbackRef.current(barcode);
              return;
            }

            if (lastBarcodeRef.current === barcode) {
              return;
            }

            lastBarcodeRef.current = barcode;
            processingRef.current = true;

            setLastBarcode(barcode);
            setProcessing(true);

            void Promise.resolve()
              .then(() => callbackRef.current(barcode))
              .catch(() => {
                if (!disposed) {
                  setError("Unable to process barcode. Close scanner and retry.");
                  scannerControls.stop();
                }
              })
              .finally(() => {
                processingRef.current = false;

                if (!disposed) {
                  setProcessing(false);
                }
              });
          }
        );

        if (!disposed && !scanned) {
          try {
            const devices =
              await navigator.mediaDevices.enumerateDevices();

            if (!disposed && !scanned) {
              setCameras(
                devices.filter(
                  device => device.kind === "videoinput"
                )
              );
            }
          } catch {
            // Camera enumeration is optional.
          }
        }

        if (!disposed && !scanned) {
          const stream = video.srcObject;

          if (typeof MediaStream !== "undefined" && stream instanceof MediaStream) {
            const track = stream.getVideoTracks()[0];

            const capabilities = track?.getCapabilities() as
              (MediaTrackCapabilities & { torch?: boolean }) |
              undefined;

            setTorchSupported(capabilities?.torch === true);
          }
        }

        if (disposed || scanned) {
          controls.stop();
          return;
        }

        setLoading(false);
      } catch (err) {
        if (disposed) return;

        stopCamera();

        if (err instanceof Error) {
          if (err.name === "NotAllowedError") {
            setError(
              "Camera permission denied. Allow camera access and retry."
            );
          } else if (err.name === "NotFoundError") {
            setError("No camera found on this device.");
          } else if (err.name === "NotReadableError") {
            setError(
              "Camera may be in use by another application."
            );
          } else {
            setError(err.message);
          }
        } else {
          setError("Unable to start camera.");
        }

        setLoading(false);
      }
    }

    void startCamera();

    return () => {
      disposed = true;
      stopCamera();
    };
  }, [retry, cameraId, continuous]);

  async function toggleTorch() {
    if (torchBusy) return;

    const stream = videoRef.current?.srcObject;

    if (typeof MediaStream === "undefined" || !(stream instanceof MediaStream)) return;

    const track = stream.getVideoTracks()[0];

    if (!track || track.readyState !== "live") return;

    const next = !torchEnabled;

    setTorchBusy(true);
    setTorchError("");

    try {
      await track.applyConstraints({
        advanced: [
          { torch: next } as MediaTrackConstraintSet
        ],
      });

      if (
        videoRef.current?.srcObject === stream &&
        track.readyState === "live"
      ) {
        setTorchEnabled(next);
      }
    } catch {
      setTorchError("Unable to change flashlight.");
    } finally {
      setTorchBusy(false);
    }
  }

  return (
    <div className="sd-scanner-overlay">
      <section
        className="sd-scanner-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sd-scanner-title"
      >
        <header className="sd-scanner-header">
          <div>
            <h2 id="sd-scanner-title">
              <Camera size={22} />
              Scan Barcode
            </h2>
            <p>Position the barcode inside the frame.</p>
          </div>

          <button
            type="button"
            className="sd-scanner-close"
            aria-label="Close scanner"
            onClick={onClose}
          >
            <X size={24} />
          </button>
        </header>

        <div className="sd-scanner-controls">
          <label htmlFor="sd-camera-select">
            Select Camera
          </label>

          <select
            id="sd-camera-select"
            value={cameraId}
            disabled={loading || processing || torchBusy}
            onChange={event =>
              setCameraId(event.target.value)
            }
          >
            <option value="">
              Automatic Camera
            </option>

            {cameras.map((camera, index) => (
              <option
                key={camera.deviceId}
                value={camera.deviceId}
              >
                {camera.label || `Camera ${index + 1}`}
              </option>
            ))}
          </select>
        </div>

        <div className="sd-scanner-preview">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
          />

          {!error && (
            <div className="sd-scanner-frame">
              <span />
            </div>
          )}

          {loading && (
            <div className="sd-scanner-message">
              Starting camera...
            </div>
          )}
        </div>

        {error && (
          <div
            className="sd-scanner-error"
            role="alert"
          >
            <p>{error}</p>

            <button
              type="button"
              onClick={() => setRetry(value => value + 1)}
            >
              Retry Camera
            </button>
          </div>
        )}

        {torchSupported && !loading && !error && (
          <button
            type="button"
            className="sd-scanner-torch"
            aria-pressed={torchEnabled}
            disabled={torchBusy}
            onClick={() => void toggleTorch()}
          >
            {torchEnabled ? "Flashlight OFF" : "Flashlight ON"}
          </button>
        )}

        {torchError && (
          <p role="alert">{torchError}</p>
        )}

        {continuous && (
          <div className="sd-continuous-controls">
            <div className="sd-continuous-status" role="status">
              {processing
                ? "Identifying product..."
                : paused
                  ? "Scanner paused"
                  : "Ready to scan"}
            </div>

            {lastBarcode && (
              <p className="sd-last-barcode">
                Last barcode: {lastBarcode}
              </p>
            )}

            <div className="sd-continuous-actions">
              <button
                type="button"
                disabled={processing || loading || !!error}
                onClick={() => {
                  pausedRef.current = !pausedRef.current;
                  setPaused(pausedRef.current);
                }}
              >
                {paused ? "Resume Scanner" : "Pause Scanner"}
              </button>

              <button
                type="button"
                disabled={
                  processing || loading || paused ||
                  !lastBarcode || !!error
                }
                onClick={() => {
                  lastBarcodeRef.current = "";
                  setLastBarcode("");
                }}
              >
                Scan Next Item
              </button>
            </div>

            <small>
              To scan the same barcode again, press Scan Next Item.
            </small>
          </div>
        )}

        <footer className="sd-scanner-footer">
          EAN, UPC, Code 128 and QR codes
        </footer>
      </section>
    </div>
  );
}
