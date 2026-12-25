import { useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import type { Vehicle } from "../types";

const ZOOMED_SIZE = 320;
const SCREEN_MARGIN = 8;

const photoUrl = ({ id }: Vehicle) => `/api/photos/${encodeURIComponent(id)}`;

/** Explains that one-off standouts are shown by the ordinary car they are based on. */
export function photoCaption({ name, attributes }: Vehicle): string {
    return attributes.baseVehicle ? `${String(attributes.baseVehicle)}, the standard version of ${name}` : name;
}

interface PhotoProps {
    vehicle: Vehicle;
    /** Set when the vehicle's name is already beside the picture, so screen readers don't repeat it. */
    isDecorative?: boolean;
}

/** Shows a vehicle's picture, or a placeholder when there is none. */
export function VehiclePhoto({ vehicle, isDecorative = false }: PhotoProps) {
    const [failedId, setFailedId] = useState<string>();
    if (!vehicle.photo || failedId === vehicle.id) {
        return <span className="photo no-photo">No photo</span>;
    }
    return (
        <img
            className="photo"
            src={photoUrl(vehicle)}
            alt={isDecorative ? "" : photoCaption(vehicle)}
            loading="lazy"
            decoding="async"
            onError={() => setFailedId(vehicle.id)}
        />
    );
}

/** A small picture that grows when the mouse is over it, above everything else on the page. */
export function ZoomPhoto({ vehicle }: { vehicle: Vehicle }) {
    const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

    const zoom = ({ currentTarget }: MouseEvent) => {
        if (!vehicle.photo) {
            return;
        }
        const { left, top, height } = currentTarget.getBoundingClientRect();
        const centred = top + height / 2 - ZOOMED_SIZE / 2;
        setPosition({
            left: Math.max(SCREEN_MARGIN, Math.min(left, innerWidth - ZOOMED_SIZE - SCREEN_MARGIN)),
            top: Math.max(SCREEN_MARGIN, Math.min(centred, innerHeight - ZOOMED_SIZE - SCREEN_MARGIN)),
        });
    };

    return (
        <span className="zoom-photo" onMouseEnter={zoom} onMouseLeave={() => setPosition(null)}>
            <VehiclePhoto vehicle={vehicle} />
            {position &&
                createPortal(
                    <span className="zoomed-photo" style={position} aria-hidden="true">
                        <VehiclePhoto vehicle={vehicle} />
                        <span>{photoCaption(vehicle)}</span>
                    </span>,
                    document.body,
                )}
        </span>
    );
}
