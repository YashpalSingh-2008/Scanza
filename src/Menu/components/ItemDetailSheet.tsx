import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, Circle, Clock, Flame, Leaf, Minus, Plus, Star, X } from 'lucide-react';
import type {
  CustomizationGroup,
  MenuItem,
  RestaurantProfile,
  SelectedCustomization,
} from '../../types/scanza';
import { DietaryMark, MenuImage } from './MenuShared';
import { formatMenuPrice, getSpiceLabel } from '../menuUtils';

interface ItemDetailSheetProps {
  item: MenuItem;
  restaurant: RestaurantProfile;
  onClose: () => void;
  onAddToCart: (
    item: MenuItem,
    quantity: number,
    customizations: SelectedCustomization[],
    specialInstructions: string
  ) => void;
}

export const ItemDetailSheet: React.FC<ItemDetailSheetProps> = ({
  item,
  restaurant,
  onClose,
  onAddToCart,
}) => {
  const groups = useMemo(() => item.customizations || [], [item.customizations]);

  const [selections, setSelections] = useState<Record<string, string[]>>(() => {
    const initial: Record<string, string[]> = {};
    groups.forEach((group) => {
      const defaults = group.options
        .filter((opt) => opt.isDefault && opt.isAvailable)
        .map((opt) => opt.id);
      if (defaults.length > 0) {
        initial[group.id] =
          group.selectionType === 'single' ? [defaults[0]] : defaults.slice(0, group.maxSelection);
      } else if (group.required && group.selectionType === 'single') {
        const firstAvailable = group.options.find((opt) => opt.isAvailable);
        initial[group.id] = firstAvailable ? [firstAvailable.id] : [];
      } else {
        initial[group.id] = [];
      }
    });
    return initial;
  });

  const [quantity, setQuantity] = useState(1);
  const [instructions, setInstructions] = useState('');

  const handleToggleOption = (group: CustomizationGroup, optionId: string) => {
    setSelections((prev) => {
      const current = prev[group.id] || [];
      if (group.selectionType === 'single') {
        if (current.includes(optionId) && !group.required && group.minSelection === 0) {
          return { ...prev, [group.id]: [] };
        }
        return { ...prev, [group.id]: [optionId] };
      }

      if (current.includes(optionId)) {
        return { ...prev, [group.id]: current.filter((id) => id !== optionId) };
      }
      if (group.maxSelection > 0 && current.length >= group.maxSelection) {
        return prev;
      }
      return { ...prev, [group.id]: [...current, optionId] };
    });
  };

  const selectedCustomizations: SelectedCustomization[] = useMemo(() => {
    const list: SelectedCustomization[] = [];
    groups.forEach((group) => {
      const chosenIds = selections[group.id] || [];
      chosenIds.forEach((optId) => {
        const opt = group.options.find((o) => o.id === optId);
        if (opt) {
          list.push({
            groupId: group.id,
            groupName: group.name,
            optionId: opt.id,
            optionName: opt.name,
            priceDelta: opt.priceDelta,
          });
        }
      });
    });
    return list;
  }, [groups, selections]);

  const missingRequiredGroup = useMemo(() => {
    return groups.find((group) => {
      const count = (selections[group.id] || []).length;
      const minReq = group.required ? Math.max(1, group.minSelection) : group.minSelection;
      return count < minReq;
    });
  }, [groups, selections]);

  const unitPrice =
    item.price + selectedCustomizations.reduce((sum, c) => sum + c.priceDelta, 0);
  const totalPrice = unitPrice * quantity;
  const spiceLabel = getSpiceLabel(item.spiceLevel);
  const canOrder = restaurant.status === 'open' && item.available;

  return (
    <motion.div
      className="sm-backdrop centered"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="sm-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={item.name}
        initial={{ y: 36, opacity: 0.9 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 36, opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm-detail-hero">
          <MenuImage src={item.image} alt={item.name} />
          <button
            type="button"
            className="sm-detail-close-float"
            onClick={onClose}
            aria-label="Close item details"
          >
            <X size={20} />
          </button>
        </div>

        <div className="sm-sheet-body">
          <div className="sm-item-badges">
            <DietaryMark dietary={item.dietary} />
            {item.bestseller && <span className="sm-tag-pill sm-tag-bestseller">Bestseller</span>}
            {item.isVegan && (
              <span className="sm-tag-pill sm-tag-vegan">
                <Leaf size={11} /> Vegan
              </span>
            )}
            {spiceLabel && (
              <span className="sm-tag-pill sm-tag-spice">
                <Flame size={11} /> {spiceLabel}
              </span>
            )}
          </div>

          <h2 className="sm-detail-title">{item.name}</h2>
          <p className="sm-detail-desc">{item.fullDescription || item.description}</p>

          <div className="sm-meta-chips">
            <span className="sm-meta-chip">
              <strong>{formatMenuPrice(item.price)}</strong> base price
            </span>
            {item.rating && (
              <span className="sm-meta-chip">
                <Star size={13} fill="currentColor" /> {item.rating.toFixed(1)}
              </span>
            )}
            <span className="sm-meta-chip">
              <Clock size={13} /> {item.prepTimeMins} mins
            </span>
            {item.calories && <span className="sm-meta-chip">{item.calories} kcal</span>}
          </div>

          {groups.map((group) => {
            const selectedIds = selections[group.id] || [];
            const isSingle = group.selectionType === 'single';
            return (
              <div key={group.id} className="sm-custom-group">
                <div className="sm-custom-group-head">
                  <div>
                    <h3 className="sm-custom-group-name">{group.name}</h3>
                    <p className="sm-custom-group-sub">
                      {group.description ||
                        (isSingle
                          ? 'Choose 1 option'
                          : `Select up to ${group.maxSelection} option${
                              group.maxSelection > 1 ? 's' : ''
                            }`)}
                    </p>
                  </div>
                  <span className={`sm-req-badge ${group.required ? 'required' : 'optional'}`}>
                    {group.required ? 'Required' : 'Optional'}
                  </span>
                </div>

                {group.options.map((opt) => {
                  const isSelected = selectedIds.includes(opt.id);
                  const reachedMax =
                    !isSingle &&
                    !isSelected &&
                    group.maxSelection > 0 &&
                    selectedIds.length >= group.maxSelection;

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`sm-custom-option ${isSelected ? 'selected' : ''}`}
                      disabled={!opt.isAvailable || reachedMax}
                      onClick={() => handleToggleOption(group, opt.id)}
                      aria-pressed={isSelected}
                    >
                      <span className="sm-custom-opt-left">
                        {isSelected ? (
                          <CheckCircle2 size={18} color="var(--sm-primary, #234E4B)" />
                        ) : (
                          <Circle size={18} color="var(--sm-muted-light, #527370)" />
                        )}
                        {opt.dietary && <DietaryMark dietary={opt.dietary} />}
                        <span className="sm-custom-opt-name">
                          {opt.name}
                          {!opt.isAvailable ? ' (Sold Out)' : ''}
                        </span>
                      </span>
                      <span className="sm-custom-opt-price">
                        {opt.priceDelta > 0 ? `+${formatMenuPrice(opt.priceDelta)}` : 'Included'}
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })}

          {item.ingredients.length > 0 && (
            <div className="sm-detail-block">
              <h4 className="sm-detail-block-title">Key Ingredients</h4>
              <div className="sm-ingredients-list">
                {item.ingredients.map((ing) => (
                  <span key={ing} className="sm-ingredient-pill">
                    {ing}
                  </span>
                ))}
              </div>
            </div>
          )}

          {item.allergens.length > 0 && (
            <div className="sm-detail-block">
              <h4 className="sm-detail-block-title">Allergens</h4>
              <p className="sm-detail-desc" style={{ marginBottom: 0 }}>
                Contains: {item.allergens.join(', ')}
              </p>
            </div>
          )}

          <div className="sm-detail-block">
            <label
              htmlFor="sm-item-instructions"
              className="sm-detail-block-title"
              style={{ display: 'block' }}
            >
              Cooking Instructions (Optional)
            </label>
            <textarea
              id="sm-item-instructions"
              className="sm-textarea"
              placeholder="e.g., No onions, sauce on the side, mild spice..."
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              maxLength={180}
            />
          </div>
        </div>

        <div className="sm-sheet-footer">
          {missingRequiredGroup && (
            <p style={{ margin: '0 0 8px', fontSize: 12, color: '#dc2626', fontWeight: 600 }}>
              Please complete required selection: {missingRequiredGroup.name}
            </p>
          )}
          <div className="sm-detail-footer-row">
            <div className="sm-qty-box" aria-label="Quantity">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
              >
                <Minus size={16} />
              </button>
              <span>{quantity}</span>
              <button
                type="button"
                onClick={() => setQuantity((q) => q + 1)}
                aria-label="Increase quantity"
              >
                <Plus size={16} />
              </button>
            </div>

            <button
              type="button"
              className="sm-primary-btn"
              disabled={!canOrder || Boolean(missingRequiredGroup)}
              onClick={() => {
                onAddToCart(item, quantity, selectedCustomizations, instructions.trim());
                onClose();
              }}
            >
              {!item.available
                ? 'Currently Unavailable'
                : restaurant.status !== 'open'
                ? 'Ordering Paused'
                : `Add to Order · ${formatMenuPrice(totalPrice)}`}
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
