import { useEffect, useRef, useState } from "react";
import {
    AddressSuggestion,
    fetchAddressById,
    fetchAddressSuggestions,
    fetchNominatim,
    NominatimResult,
} from "../lib/address";

export function AddressLookupField({
    value,
    onValueChange,
    onSelectAddress,
    placeholder,
    onNoResults,
}: {
    value: string;
    onValueChange: (value: string) => void;
    onSelectAddress: (result: NominatimResult) => void;
    placeholder: string;
    onNoResults?: () => void;
}) {
    const [suggestions, setSuggestions] = useState<NominatimResult[]>([]);
    const [ukSuggestions, setUkSuggestions] = useState<AddressSuggestion[]>([]);
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [searched, setSearched] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);

    // After an address is chosen, move the cursor to the house number and
    // street field that follows, so the customer completes the address.
    const focusHouseField = () => {
        setTimeout(() => {
            const current = inputRef.current;
            if (!current) return;
            const inputs = Array.from(document.querySelectorAll<HTMLInputElement>("input"));
            const next = inputs
                .slice(inputs.indexOf(current) + 1)
                .find((el) => /house|flat/i.test(el.placeholder) && !el.disabled);
            if (next && !next.value) next.focus();
        }, 50);
    };

    useEffect(() => {
        const q = value.trim();

        if (!open || q.length < 3) {
            setSuggestions([]);
            setUkSuggestions([]);
            return;
        }

        const t = setTimeout(async () => {
            try {
                setLoading(true);
                setSearched(false);

                // Full UK address lookup (any postcode, inside or outside London).
                // Falls back to the existing lookup when it is not configured.
                const uk = await fetchAddressSuggestions(q);
                if (uk.enabled) {
                    setSuggestions([]);
                    setUkSuggestions(uk.suggestions);
                    setSearched(true);
                    return;
                }
                setUkSuggestions([]);

                const results = await fetchNominatim(`${q}`);
                const filtered = results ?? [];

                setSuggestions(filtered);
                setSearched(true);
            } catch {
                setSuggestions([]);
                setUkSuggestions([]);
                setSearched(true);
            } finally {
                setLoading(false);
            }
        }, 400);

        return () => clearTimeout(t);
    }, [value, open]);
    useEffect(() => {
        if (open && searched && !loading && suggestions.length === 0 && ukSuggestions.length === 0) {
            onNoResults?.();
        }
    }, [open, searched, loading, suggestions.length, ukSuggestions.length]);
    return (
        <div className="relative">
            <input
                ref={inputRef}
                value={value}
                onChange={(e) => {
                    onValueChange(e.target.value);
                    setOpen(true);
                    setSearched(false);
                }}
                placeholder={placeholder}
                className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm text-slate-800 outline-none"
            />

            {open && ukSuggestions.length > 0 && (
                <div className="absolute z-20 mt-2 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                    <ul className="max-h-64 overflow-auto">
                        {ukSuggestions.map((sug) => (
                            <li key={sug.id}>
                                <button
                                    type="button"
                                    className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-50"
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={async () => {
                                        const full = sug.result ?? (await fetchAddressById(sug.id));
                                        if (!full) return;
                                        onSelectAddress(full);
                                        focusHouseField();
                                        setOpen(false);
                                        setUkSuggestions([]);
                                        setSearched(false);
                                    }}
                                >
                                    <div className="font-medium text-slate-900">{sug.address}</div>
                                    {sug.hint && (
                                        <div className="text-xs text-slate-500">{sug.hint}</div>
                                    )}
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {open && suggestions.length > 0 && (
                <div className="absolute z-20 mt-2 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                    <ul className="max-h-64 overflow-auto">
                        {suggestions.map((sug, idx) => {
                            const addr = sug.address;
                            const city =
                                addr?.city ??
                                addr?.town ??
                                addr?.village ??
                                addr?.suburb ??
                                addr?.county ??
                                "";

                            return (
                                <li key={idx}>
                                    <button
                                        type="button"
                                        className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-50"
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => {
                                            onSelectAddress(sug);
                                            focusHouseField();
                                            setOpen(false);
                                            setSuggestions([]);
                                            setSearched(false);
                                        }}
                                    >
                                        <div className="truncate font-medium text-slate-900">{sug.displayName}</div>
                                        <div className="text-sm text-slate-500 truncate">
                                            {addr?.postcode ? `Postcode: ${addr.postcode}` : ""}
                                            {city ? (addr?.postcode ? ` • ${city}` : city) : ""}
                                        </div>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            )}

            {open && searched && !loading && suggestions.length === 0 && ukSuggestions.length === 0 && (
                <div className="mt-2 text-sm text-rose-600">
                    No results found. Try a postcode or a street name.
                </div>
            )}
        </div>
    );
}
