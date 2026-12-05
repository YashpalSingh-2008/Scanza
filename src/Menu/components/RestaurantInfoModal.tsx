import React from 'react';
import { motion } from 'framer-motion';
import { MapPin, Phone, X } from 'lucide-react';
import type { RestaurantProfile } from '../../types/scanza';

interface RestaurantInfoModalProps {
  restaurant: RestaurantProfile;
  todayName: string;
  onClose: () => void;
}

export const RestaurantInfoModal: React.FC<RestaurantInfoModalProps> = ({
  restaurant,
  todayName,
  onClose,
}) => {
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
        aria-label={`About ${restaurant.name}`}
        initial={{ y: 36, opacity: 0.9 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 36, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm-sheet-header">
          <div>
            <h2 className="sm-sheet-title">{restaurant.name}</h2>
            <span style={{ fontSize: 12, color: 'var(--sm-muted)' }}>{restaurant.tagline}</span>
          </div>
          <button
            type="button"
            className="sm-close-btn"
            onClick={onClose}
            aria-label="Close restaurant info"
          >
            <X size={18} />
          </button>
        </div>

        <div className="sm-sheet-body">
          <p style={{ marginTop: 0, fontSize: 14, color: 'var(--sm-muted)' }}>
            {restaurant.description}
          </p>

          <div className="sm-detail-block">
            <h4 className="sm-detail-block-title">Location &amp; Contact</h4>
            <p style={{ margin: '0 0 8px', fontSize: 14, display: 'flex', gap: 8 }}>
              <MapPin size={16} style={{ flexShrink: 0, marginTop: 3 }} />
              <span>{restaurant.address}</span>
            </p>
            <p style={{ margin: 0, fontSize: 14, display: 'flex', gap: 8 }}>
              <Phone size={16} style={{ flexShrink: 0, marginTop: 3 }} />
              <span>{restaurant.phone}</span>
            </p>
          </div>

          <div className="sm-detail-block">
            <h4 className="sm-detail-block-title">Opening Hours</h4>
            {restaurant.schedule.map((slot) => (
              <div
                key={slot.day}
                className={`sm-hours-row ${slot.day === todayName ? 'today' : ''}`}
              >
                <span>{slot.day}</span>
                <span>{slot.isClosed ? 'Closed' : `${slot.open} – ${slot.close}`}</span>
              </div>
            ))}
          </div>

          {restaurant.foodPolicies.length > 0 && (
            <div className="sm-detail-block">
              <h4 className="sm-detail-block-title">Kitchen Policies</h4>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--sm-muted)' }}>
                {restaurant.foodPolicies.map((policy) => (
                  <li key={policy} style={{ marginBottom: 6 }}>
                    {policy}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};
