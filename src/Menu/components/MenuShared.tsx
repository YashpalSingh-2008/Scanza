import React, { useState } from 'react';
import {
  Bell,
  Droplets,
  Receipt,
  Sparkles,
  Utensils,
  UtensilsCrossed,
} from 'lucide-react';
import type { DietaryType, ServiceIconType } from '../../types/scanza';

export const ServiceIcon: React.FC<{ icon: ServiceIconType }> = ({ icon }) => {
  switch (icon) {
    case 'droplets':
      return <Droplets size={18} />;
    case 'receipt':
      return <Receipt size={18} />;
    case 'utensils':
      return <Utensils size={18} />;
    case 'sparkles':
      return <Sparkles size={18} />;
    case 'bell':
    default:
      return <Bell size={18} />;
  }
};

export const MenuImage: React.FC<{ src: string; alt: string; className?: string }> = ({
  src,
  alt,
  className,
}) => {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div className="sm-img-fallback" role="img" aria-label={alt}>
        <UtensilsCrossed size={20} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
};

export const DietaryMark: React.FC<{ dietary: DietaryType }> = ({ dietary }) => {
  const label =
    dietary === 'veg' ? 'Vegetarian' : dietary === 'egg' ? 'Contains Egg' : 'Non-Vegetarian';
  return <span className={`sm-dietary-mark ${dietary}`} title={label} aria-label={label} />;
};
