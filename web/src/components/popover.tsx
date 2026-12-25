import { useId, useRef, useState, type CSSProperties, type ReactNode, type ToggleEvent } from "react";

const SCREEN_MARGIN = 8;
const GAP = 6;
const MINIMUM_HEIGHT = 260;

interface Props {
    /** Names the button and the panel for screen readers. */
    label: string;
    button: ReactNode;
    buttonClass: string;
    width: number;
    /** Draws the panel. The id lets a button inside it close the panel. */
    children: (panelId: string) => ReactNode;
}

/**
 * Opens a panel next to its button. The browser draws the panel above the rest
 * of the page, so a scrolling table never cuts it off, and closes it on Escape
 * or a click elsewhere.
 */
export function Popover({ label, button, buttonClass, width, children }: Props) {
    const panelId = useId();
    const trigger = useRef<HTMLButtonElement>(null);
    const [isOpen, setIsOpen] = useState(false);
    const [position, setPosition] = useState<CSSProperties>({});

    const place = (event: ToggleEvent) => {
        const box = trigger.current?.getBoundingClientRect();
        if (event.newState !== "open" || !box) {
            return;
        }
        const fits = Math.min(width, innerWidth - 2 * SCREEN_MARGIN);
        const top = Math.max(SCREEN_MARGIN, Math.min(box.bottom + GAP, innerHeight - MINIMUM_HEIGHT));
        setPosition({
            left: Math.max(SCREEN_MARGIN, Math.min(box.left, innerWidth - fits - SCREEN_MARGIN)),
            top,
            width: fits,
            maxHeight: innerHeight - top - SCREEN_MARGIN,
        });
        setIsOpen(true);
    };

    return (
        <>
            <button
                ref={trigger}
                type="button"
                className={buttonClass}
                aria-label={label}
                aria-expanded={isOpen}
                popoverTarget={panelId}
            >
                {button}
            </button>
            <div
                id={panelId}
                popover="auto"
                role="dialog"
                aria-label={label}
                className="popover"
                style={position}
                onBeforeToggle={place}
                onToggle={(event) => setIsOpen(event.newState === "open")}
            >
                {isOpen && children(panelId)}
            </div>
        </>
    );
}
