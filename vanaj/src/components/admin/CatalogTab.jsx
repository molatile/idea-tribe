import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  Compass,
  ExternalLink,
  Film,
  Hammer,
  ImagePlus,
  Layers,
  Pencil,
  Plus,
  Save,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import {
  FLASHCARD_LANGUAGES,
  MARKETPLACE_CATEGORIES,
  PLACE_TYPES,
  WORKSHOP_DIFFICULTIES,
} from '../../data/siteDefaults';

const SECTIONS = [
  {
    id: 'marketplace',
    label: 'Marketplace',
    singular: 'Product',
    route: '/marketplace',
    icon: ShoppingBag,
    subFilters: ['All', ...MARKETPLACE_CATEGORIES],
    getSubFilterValue: (item) => item.category || '',
  },
  {
    id: 'tourism_places',
    label: 'Tourism Places',
    singular: 'Place',
    route: '/tourism',
    icon: Compass,
    subFilters: ['All', ...PLACE_TYPES],
    getSubFilterValue: (item) => item.type || '',
  },
  {
    id: 'workshops',
    label: 'Workshops',
    singular: 'Workshop',
    route: '/tourism?section=workshops',
    icon: Hammer,
    subFilters: ['All', ...WORKSHOP_DIFFICULTIES],
    getSubFilterValue: (item) => item.difficulty || '',
  },
  {
    id: 'dance',
    label: 'Dances',
    singular: 'Dance',
    route: '/dance',
    icon: Film,
    subFilters: ['All'],
    getSubFilterValue: () => '',
  },
  {
    id: 'food',
    label: 'Food & Cuisine',
    singular: 'Dish',
    route: '/food',
    icon: Utensils,
    subFilters: ['All'],
    getSubFilterValue: () => '',
  },
  {
    id: 'flashcards',
    label: 'Flashcards',
    singular: 'Flashcard',
    route: '/languages',
    icon: BookOpen,
    subFilters: ['All', ...FLASHCARD_LANGUAGES],
    getSubFilterValue: (item) => item.language || '',
  },
  {
    id: 'festivals',
    label: 'Festivals',
    singular: 'Festival',
    route: '/',
    icon: CalendarDays,
    subFilters: ['All'],
    getSubFilterValue: () => '',
  },
  {
    id: 'sacred_symbols',
    label: 'Sacred Symbols',
    singular: 'Symbol',
    route: '/',
    icon: Sparkles,
    subFilters: ['All'],
    getSubFilterValue: () => '',
  },
];

function createEmptyForm(sectionId) {
  switch (sectionId) {
    case 'marketplace':
      return {
        name: '',
        category: 'Clothes',
        tribe: '',
        price: '',
        discountPrice: '',
        materials: '',
        significance: '',
        description: '',
        image: '',
        keywords: '',
      };
    case 'tourism_places':
      return {
        name: '',
        district: '',
        type: 'Waterfall',
        shortDesc: '',
        description: '',
        bestTime: 'October to March',
        howToReach: '',
        nearbyAttractions: '',
        lat: '23.3441',
        lng: '85.3096',
        image: '',
      };
    case 'workshops':
      return {
        name: '',
        artisanName: '',
        artisanTribe: '',
        artisanExperience: '10 Years',
        duration: '2 hours',
        price: '₹800',
        difficulty: 'Beginner',
        languages: 'Hindi, Sadri',
        filledSeats: '0',
        totalSeats: '12',
        learn: '',
        image: '',
        about: '',
      };
    case 'dance':
      return {
        name: '',
        tribe: '',
        occasion: '',
        region: 'Jharkhand',
        significance: '',
        videoSrc: '',
      };
    case 'food':
      return {
        name: '',
        tribe: 'Pan Jharkhand',
        ingredients: '',
        howItsMade: '',
        season: 'Year-round',
        district: 'Across Jharkhand',
        image: '',
      };
    case 'flashcards':
      return {
        language: 'Santali',
        word: '',
        meaning: '',
      };
    case 'festivals':
      return {
        name: '',
        emoji: '🥁',
      };
    case 'sacred_symbols':
      return {
        tribe: '',
        name: '',
        meaning: '',
        emoji: '🌿',
      };
    default:
      return {};
  }
}

function createFormFromItem(sectionId, item = {}) {
  const id = item.id !== undefined && item.id !== null ? String(item.id) : '';
  switch (sectionId) {
    case 'marketplace':
      return {
        id,
        name: item.name || '',
        category: item.category || 'Clothes',
        tribe: item.tribe || '',
        price: item.price || '',
        discountPrice: item.discountPrice || '',
        materials: item.materials || '',
        significance: item.significance || '',
        description: item.description || '',
        image: item.image || '',
        keywords: Array.isArray(item.keywords) ? item.keywords.join(', ') : (item.keywords || ''),
      };
    case 'tourism_places':
      return {
        id,
        name: item.name || '',
        district: item.district || '',
        type: item.type || 'Waterfall',
        shortDesc: item.shortDesc || '',
        description: item.description || '',
        bestTime: item.bestTime || 'October to March',
        howToReach: item.howToReach || '',
        nearbyAttractions: item.nearbyAttractions || '',
        lat: String(item.coordinates?.[0] ?? item.lat ?? '23.3441'),
        lng: String(item.coordinates?.[1] ?? item.lng ?? '85.3096'),
        image: item.image || '',
      };
    case 'workshops':
      return {
        id,
        name: item.name || '',
        artisanName: item.artisan?.name || item.artisanName || '',
        artisanTribe: item.artisan?.tribe || item.artisanTribe || '',
        artisanExperience: item.artisan?.experience || item.artisanExperience || '10 Years',
        artisanAvatar: item.artisan?.avatar || item.artisanAvatar || '',
        duration: item.duration || '2 hours',
        price: item.price || '₹800',
        difficulty: item.difficulty || 'Beginner',
        languages: item.languages || 'Hindi, Sadri',
        filledSeats: String(item.seats?.filled ?? item.filledSeats ?? '0'),
        totalSeats: String(item.seats?.total ?? item.totalSeats ?? '12'),
        learn: Array.isArray(item.learn) ? item.learn.join(', ') : (item.learn || ''),
        image: item.image || '',
        about: item.about || '',
      };
    case 'dance':
      return {
        id,
        name: item.name || '',
        tribe: item.tribe || '',
        occasion: item.occasion || '',
        region: item.region || 'Jharkhand',
        significance: item.significance || '',
        videoSrc: item.videoSrc || '',
      };
    case 'food':
      return {
        id,
        name: item.name || '',
        tribe: item.tribe || 'Pan Jharkhand',
        ingredients: item.ingredients || '',
        howItsMade: item.howItsMade || '',
        season: item.season || 'Year-round',
        district: item.district || 'Across Jharkhand',
        image: item.image || '',
      };
    case 'flashcards':
      return {
        id,
        language: item.language || 'Santali',
        word: item.word || '',
        meaning: item.meaning || '',
      };
    case 'festivals':
      return {
        id,
        name: item.name || '',
        emoji: item.emoji || '🥁',
      };
    case 'sacred_symbols':
      return {
        id,
        tribe: item.tribe || '',
        name: item.name || '',
        meaning: item.meaning || '',
        iconKey: item.iconKey || 'custom',
        emoji: item.emoji || '🌿',
      };
    default:
      return { ...item, id };
  }
}

async function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxDim = 900;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function getItemTitle(sectionId, item) {
  if (sectionId === 'flashcards') return `${item.word} — ${item.meaning}`;
  return item.name || 'Untitled Item';
}

function getItemSubtitle(sectionId, item) {
  switch (sectionId) {
    case 'marketplace':
      return `${item.category || 'Product'} • ${item.tribe || 'Various Tribes'} • ${item.discountPrice || item.price || ''}`;
    case 'tourism_places':
      return `${item.type || 'Destination'} • ${item.district || 'Jharkhand'}`;
    case 'workshops':
      return `${item.artisan?.name || 'Artisan'} (${item.artisan?.tribe || 'Tribal'}) • ${item.duration || ''} • ${item.price || ''}`;
    case 'dance':
      return `${item.tribe || ''} Tribe • ${item.region || 'Jharkhand'} • ${item.hasVideo ? 'Video Ready' : 'Video Pending'}`;
    case 'food':
      return `${item.tribe || ''} • ${item.district || 'Jharkhand'}`;
    case 'flashcards':
      return `${item.language || 'Santali'} Vocabulary Card`;
    case 'festivals':
      return `Festival Strip Marquee (${item.emoji || '🥁'})`;
    case 'sacred_symbols':
      return `${item.tribe || ''} • ${item.meaning || ''}`;
    default:
      return '';
  }
}

function getSearchText(sectionId, item) {
  return [
    item.id,
    item.name,
    item.tribe,
    item.category,
    item.district,
    item.type,
    item.region,
    item.occasion,
    item.ingredients,
    item.language,
    item.word,
    item.meaning,
    item.artisan?.name,
    item.description,
    item.shortDesc,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

const inputCls =
  'w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] placeholder-[#FDF0E0]/35 text-sm focus:outline-none focus:border-vanaj-ochre';

const labelCls = 'block text-xs uppercase tracking-wider text-[#FDF0E0]/75 mb-1 font-semibold';

/**
 * Unified Site Content Manager for Admin Console.
 * Supports adding and permanently removing items across every page on Vanaj.
 */
const CatalogTab = ({
  sectionsData = {},
  tableMissing = false,
  onSaveItem,
  onRemoveItem,
}) => {
  const [activeSection, setActiveSection] = useState('marketplace');
  const [searchQuery, setSearchQuery] = useState('');
  const [subFilter, setSubFilter] = useState('All');
  const [showAddForm, setShowAddForm] = useState(false);
  const [formState, setFormState] = useState(() => createEmptyForm('marketplace'));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingItemId, setEditingItemId] = useState(null);
  const [editFormState, setEditFormState] = useState({});
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState(null);
  const [busyRemoveId, setBusyRemoveId] = useState('');
  const [imageProcessing, setImageProcessing] = useState(false);

  const sectionMeta = SECTIONS.find((s) => s.id === activeSection) || SECTIONS[0];
  const currentItems = useMemo(() => sectionsData[activeSection] || [], [sectionsData, activeSection]);

  const handleSelectSection = (nextSectionId) => {
    setActiveSection(nextSectionId);
    setSubFilter('All');
    setSearchQuery('');
    setConfirmRemoveId(null);
    setEditingItemId(null);
    setEditFormState({});
    setFormState(createEmptyForm(nextSectionId));
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return currentItems.filter((item) => {
      if (subFilter !== 'All') {
        const val = sectionMeta.getSubFilterValue(item).toLowerCase();
        if (val !== subFilter.toLowerCase()) return false;
      }
      if (!q) return true;
      return getSearchText(activeSection, item).includes(q);
    });
  }, [currentItems, searchQuery, subFilter, sectionMeta, activeSection]);

  const updateField = (key, value) => {
    setFormState((prev) => ({ ...prev, [key]: value }));
  };

  const updateEditField = (key, value) => {
    setEditFormState((prev) => ({ ...prev, [key]: value }));
  };

  const handleImageFileChange = async (e, onSetImage = (url) => updateField('image', url)) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageProcessing(true);
    try {
      const dataUrl = await compressImageFile(file);
      onSetImage(dataUrl);
    } catch (err) {
      alert(err?.message || 'Could not process selected image.');
    } finally {
      setImageProcessing(false);
      e.target.value = '';
    }
  };

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const ok = await onSaveItem(activeSection, formState);
      if (ok) {
        setFormState(createEmptyForm(activeSection));
        setShowAddForm(false);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartEdit = (item) => {
    setConfirmRemoveId(null);
    setShowAddForm(false);
    setEditingItemId(String(item.id));
    setEditFormState(createFormFromItem(activeSection, item));
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    setIsSavingEdit(true);
    try {
      const ok = await onSaveItem(activeSection, editFormState);
      if (ok) {
        setEditingItemId(null);
        setEditFormState({});
      }
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleConfirmRemove = async (itemId) => {
    setBusyRemoveId(String(itemId));
    try {
      const ok = await onRemoveItem(activeSection, itemId);
      if (ok) {
        setConfirmRemoveId(null);
      }
    } finally {
      setBusyRemoveId('');
    }
  };

  const renderImageInput = (placeholderPath, state = formState, onChangeField = updateField) => (
    <div className="md:col-span-2 space-y-2">
      <label className={labelCls}>Image URL / Path or Upload</label>
      <div className="flex flex-col sm:flex-row gap-2.5">
        <input
          type="text"
          value={state.image || ''}
          onChange={(e) => onChangeField('image', e.target.value)}
          placeholder={placeholderPath}
          className={`${inputCls} flex-1`}
        />
        <label className="min-h-[44px] px-4 py-2 rounded-xl border border-vanaj-ochre/35 bg-[#140B05] hover:bg-vanaj-ochre/15 text-vanaj-ochre text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 transition-colors">
          <ImagePlus size={16} />
          <span>{imageProcessing ? 'Processing...' : 'Upload Image'}</span>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => handleImageFileChange(e, (url) => onChangeField('image', url))}
            className="hidden"
          />
        </label>
      </div>
      {state.image && (
        <div className="flex items-center gap-3 pt-1">
          <img
            src={state.image}
            alt="Preview"
            className="w-14 h-14 rounded-lg object-cover border border-vanaj-ochre/30 bg-black/30"
          />
          <span className="text-xs text-[#FDF0E0]/60">Image preview ready</span>
          <button
            type="button"
            onClick={() => onChangeField('image', '')}
            className="text-xs text-red-300 hover:underline ml-auto"
          >
            Clear image
          </button>
        </div>
      )}
    </div>
  );

  const renderFormFields = (state = formState, onChangeField = updateField, idPrefix = 'add') => {
    switch (activeSection) {
      case 'marketplace':
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${idPrefix}-cat-prod-name`} className={labelCls}>Product Name *</label>
              <input
                id={`${idPrefix}-cat-prod-name`}
                type="text"
                required
                value={state.name || ''}
                onChange={(e) => onChangeField('name', e.target.value)}
                placeholder="e.g. Santhal Handwoven Stole"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-prod-category`} className={labelCls}>Category *</label>
              <select
                id={`${idPrefix}-cat-prod-category`}
                value={state.category || 'Clothes'}
                onChange={(e) => onChangeField('category', e.target.value)}
                className={inputCls}
              >
                {MARKETPLACE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-prod-tribe`} className={labelCls}>Tribe / Origin</label>
              <input
                id={`${idPrefix}-cat-prod-tribe`}
                type="text"
                value={state.tribe || ''}
                onChange={(e) => onChangeField('tribe', e.target.value)}
                placeholder="e.g. Santhal Tribe"
                className={inputCls}
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor={`${idPrefix}-cat-prod-price`} className={labelCls}>Price (INR) *</label>
                <input
                  id={`${idPrefix}-cat-prod-price`}
                  type="text"
                  required
                  value={state.price || ''}
                  onChange={(e) => onChangeField('price', e.target.value)}
                  placeholder="e.g. ₹1,499"
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor={`${idPrefix}-cat-prod-discount`} className={labelCls}>Sale Price</label>
                <input
                  id={`${idPrefix}-cat-prod-discount`}
                  type="text"
                  value={state.discountPrice || ''}
                  onChange={(e) => onChangeField('discountPrice', e.target.value)}
                  placeholder="e.g. ₹999"
                  className={inputCls}
                />
              </div>
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-prod-materials`} className={labelCls}>Materials</label>
              <input
                id={`${idPrefix}-cat-prod-materials`}
                type="text"
                value={state.materials || ''}
                onChange={(e) => onChangeField('materials', e.target.value)}
                placeholder="e.g. Handwoven cotton & natural dye"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-prod-keywords`} className={labelCls}>Search Keywords (comma separated)</label>
              <input
                id={`${idPrefix}-cat-prod-keywords`}
                type="text"
                value={state.keywords || ''}
                onChange={(e) => onChangeField('keywords', e.target.value)}
                placeholder="e.g. shawl, stole, santhal, cloth"
                className={inputCls}
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor={`${idPrefix}-cat-prod-desc`} className={labelCls}>Description</label>
              <textarea
                id={`${idPrefix}-cat-prod-desc`}
                rows={2}
                value={state.description || ''}
                onChange={(e) => onChangeField('description', e.target.value)}
                placeholder="Describe the craftsmanship and styling..."
                className={`${inputCls} min-h-[72px]`}
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor={`${idPrefix}-cat-prod-sig`} className={labelCls}>Cultural Significance</label>
              <input
                id={`${idPrefix}-cat-prod-sig`}
                type="text"
                value={state.significance || ''}
                onChange={(e) => onChangeField('significance', e.target.value)}
                placeholder="e.g. Worn during Sohrai harvest celebrations"
                className={inputCls}
              />
            </div>
            {renderImageInput('/models/clothes/santhali cloth.png or https://...', state, onChangeField)}
          </div>
        );

      case 'tourism_places':
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${idPrefix}-cat-place-name`} className={labelCls}>Place Name *</label>
              <input
                id={`${idPrefix}-cat-place-name`}
                type="text"
                required
                value={state.name || ''}
                onChange={(e) => onChangeField('name', e.target.value)}
                placeholder="e.g. Sita Falls"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-place-district`} className={labelCls}>District *</label>
              <input
                id={`${idPrefix}-cat-place-district`}
                type="text"
                required
                value={state.district || ''}
                onChange={(e) => onChangeField('district', e.target.value)}
                placeholder="e.g. Ranchi"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-place-type`} className={labelCls}>Place Type *</label>
              <select
                id={`${idPrefix}-cat-place-type`}
                value={state.type || 'Waterfall'}
                onChange={(e) => onChangeField('type', e.target.value)}
                className={inputCls}
              >
                {PLACE_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor={`${idPrefix}-cat-place-lat`} className={labelCls}>Latitude</label>
                <input
                  id={`${idPrefix}-cat-place-lat`}
                  type="text"
                  value={state.lat || ''}
                  onChange={(e) => onChangeField('lat', e.target.value)}
                  placeholder="23.3441"
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor={`${idPrefix}-cat-place-lng`} className={labelCls}>Longitude</label>
                <input
                  id={`${idPrefix}-cat-place-lng`}
                  type="text"
                  value={state.lng || ''}
                  onChange={(e) => onChangeField('lng', e.target.value)}
                  placeholder="85.3096"
                  className={inputCls}
                />
              </div>
            </div>
            <div className="md:col-span-2">
              <label htmlFor={`${idPrefix}-cat-place-short`} className={labelCls}>Short Summary</label>
              <input
                id={`${idPrefix}-cat-place-short`}
                type="text"
                value={state.shortDesc || ''}
                onChange={(e) => onChangeField('shortDesc', e.target.value)}
                placeholder="Brief one-line card summary..."
                className={inputCls}
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor={`${idPrefix}-cat-place-desc`} className={labelCls}>Full Description</label>
              <textarea
                id={`${idPrefix}-cat-place-desc`}
                rows={2}
                value={state.description || ''}
                onChange={(e) => onChangeField('description', e.target.value)}
                placeholder="Detailed description shown on destination page..."
                className={`${inputCls} min-h-[72px]`}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-place-time`} className={labelCls}>Best Time to Visit</label>
              <input
                id={`${idPrefix}-cat-place-time`}
                type="text"
                value={state.bestTime || ''}
                onChange={(e) => onChangeField('bestTime', e.target.value)}
                placeholder="October to March"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-place-reach`} className={labelCls}>How to Reach</label>
              <input
                id={`${idPrefix}-cat-place-reach`}
                type="text"
                value={state.howToReach || ''}
                onChange={(e) => onChangeField('howToReach', e.target.value)}
                placeholder="40 km from Ranchi by road"
                className={inputCls}
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor={`${idPrefix}-cat-place-nearby`} className={labelCls}>Nearby Attractions</label>
              <input
                id={`${idPrefix}-cat-place-nearby`}
                type="text"
                value={state.nearbyAttractions || ''}
                onChange={(e) => onChangeField('nearbyAttractions', e.target.value)}
                placeholder="e.g. Jonha Falls, Hundru Falls"
                className={inputCls}
              />
            </div>
            {renderImageInput('/images/tourism/hundru falls.png or https://...', state, onChangeField)}
          </div>
        );

      case 'workshops':
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${idPrefix}-cat-ws-name`} className={labelCls}>Workshop Title *</label>
              <input
                id={`${idPrefix}-cat-ws-name`}
                type="text"
                required
                value={state.name || ''}
                onChange={(e) => onChangeField('name', e.target.value)}
                placeholder="e.g. Terracotta Pottery Immersion"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-ws-artisan`} className={labelCls}>Master Artisan Name *</label>
              <input
                id={`${idPrefix}-cat-ws-artisan`}
                type="text"
                required
                value={state.artisanName || ''}
                onChange={(e) => onChangeField('artisanName', e.target.value)}
                placeholder="e.g. Somra Mahli"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-ws-tribe`} className={labelCls}>Artisan Tribe</label>
              <input
                id={`${idPrefix}-cat-ws-tribe`}
                type="text"
                value={state.artisanTribe || ''}
                onChange={(e) => onChangeField('artisanTribe', e.target.value)}
                placeholder="e.g. Mahli"
                className={inputCls}
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor={`${idPrefix}-cat-ws-duration`} className={labelCls}>Duration</label>
                <input
                  id={`${idPrefix}-cat-ws-duration`}
                  type="text"
                  value={state.duration || ''}
                  onChange={(e) => onChangeField('duration', e.target.value)}
                  placeholder="2 hours"
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor={`${idPrefix}-cat-ws-price`} className={labelCls}>Price</label>
                <input
                  id={`${idPrefix}-cat-ws-price`}
                  type="text"
                  value={state.price || ''}
                  onChange={(e) => onChangeField('price', e.target.value)}
                  placeholder="₹800"
                  className={inputCls}
                />
              </div>
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-ws-diff`} className={labelCls}>Difficulty</label>
              <select
                id={`${idPrefix}-cat-ws-diff`}
                value={state.difficulty || 'Beginner'}
                onChange={(e) => onChangeField('difficulty', e.target.value)}
                className={inputCls}
              >
                {WORKSHOP_DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-ws-langs`} className={labelCls}>Languages</label>
              <input
                id={`${idPrefix}-cat-ws-langs`}
                type="text"
                value={state.languages || ''}
                onChange={(e) => onChangeField('languages', e.target.value)}
                placeholder="Hindi, Sadri"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-ws-seats`} className={labelCls}>Total Seats</label>
              <input
                id={`${idPrefix}-cat-ws-seats`}
                type="number"
                min="1"
                value={state.totalSeats || '12'}
                onChange={(e) => onChangeField('totalSeats', e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-ws-learn`} className={labelCls}>What You'll Learn (comma separated)</label>
              <input
                id={`${idPrefix}-cat-ws-learn`}
                type="text"
                value={state.learn || ''}
                onChange={(e) => onChangeField('learn', e.target.value)}
                placeholder="Clay prep, Wheel shaping, Firing"
                className={inputCls}
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor={`${idPrefix}-cat-ws-about`} className={labelCls}>About Workshop</label>
              <textarea
                id={`${idPrefix}-cat-ws-about`}
                rows={2}
                value={state.about || ''}
                onChange={(e) => onChangeField('about', e.target.value)}
                placeholder="Describe the hands-on experience..."
                className={`${inputCls} min-h-[72px]`}
              />
            </div>
            {renderImageInput('https://images.unsplash.com/...', state, onChangeField)}
          </div>
        );

      case 'dance':
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${idPrefix}-cat-dance-name`} className={labelCls}>Dance Name *</label>
              <input
                id={`${idPrefix}-cat-dance-name`}
                type="text"
                required
                value={state.name || ''}
                onChange={(e) => onChangeField('name', e.target.value)}
                placeholder="e.g. Chhau Folk Dance"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-dance-tribe`} className={labelCls}>Tribe / Community *</label>
              <input
                id={`${idPrefix}-cat-dance-tribe`}
                type="text"
                required
                value={state.tribe || ''}
                onChange={(e) => onChangeField('tribe', e.target.value)}
                placeholder="e.g. Seraikela / Bhumij"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-dance-occasion`} className={labelCls}>Occasion / Festival</label>
              <input
                id={`${idPrefix}-cat-dance-occasion`}
                type="text"
                value={state.occasion || ''}
                onChange={(e) => onChangeField('occasion', e.target.value)}
                placeholder="e.g. Chaitra Parva"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-dance-region`} className={labelCls}>Region</label>
              <input
                id={`${idPrefix}-cat-dance-region`}
                type="text"
                value={state.region || ''}
                onChange={(e) => onChangeField('region', e.target.value)}
                placeholder="e.g. Seraikela-Kharsawan"
                className={inputCls}
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor={`${idPrefix}-cat-dance-video`} className={labelCls}>Video URL / Path (optional — leave blank for Video Coming Soon)</label>
              <input
                id={`${idPrefix}-cat-dance-video`}
                type="text"
                value={state.videoSrc || ''}
                onChange={(e) => onChangeField('videoSrc', e.target.value)}
                placeholder="/videos/dance/ho-folk dance.mp4 or https://..."
                className={inputCls}
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor={`${idPrefix}-cat-dance-sig`} className={labelCls}>Cultural Significance</label>
              <textarea
                id={`${idPrefix}-cat-dance-sig`}
                rows={2}
                value={state.significance || ''}
                onChange={(e) => onChangeField('significance', e.target.value)}
                placeholder="Describe the rhythm, movements, and story..."
                className={`${inputCls} min-h-[72px]`}
              />
            </div>
          </div>
        );

      case 'food':
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${idPrefix}-cat-food-name`} className={labelCls}>Dish Name *</label>
              <input
                id={`${idPrefix}-cat-food-name`}
                type="text"
                required
                value={state.name || ''}
                onChange={(e) => onChangeField('name', e.target.value)}
                placeholder="e.g. Arsa Pitha"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-food-tribe`} className={labelCls}>Tribe / Origin *</label>
              <input
                id={`${idPrefix}-cat-food-tribe`}
                type="text"
                required
                value={state.tribe || ''}
                onChange={(e) => onChangeField('tribe', e.target.value)}
                placeholder="e.g. Santhali tribe or Pan Jharkhand"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-food-season`} className={labelCls}>Best Season</label>
              <input
                id={`${idPrefix}-cat-food-season`}
                type="text"
                value={state.season || ''}
                onChange={(e) => onChangeField('season', e.target.value)}
                placeholder="Festivals, Winter"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-food-district`} className={labelCls}>District / Region</label>
              <input
                id={`${idPrefix}-cat-food-district`}
                type="text"
                value={state.district || ''}
                onChange={(e) => onChangeField('district', e.target.value)}
                placeholder="e.g. Ranchi, Gumla"
                className={inputCls}
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor={`${idPrefix}-cat-food-ing`} className={labelCls}>Ingredients</label>
              <input
                id={`${idPrefix}-cat-food-ing`}
                type="text"
                value={state.ingredients || ''}
                onChange={(e) => onChangeField('ingredients', e.target.value)}
                placeholder="Rice flour, jaggery, sesame seeds"
                className={inputCls}
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor={`${idPrefix}-cat-food-made`} className={labelCls}>How It's Made</label>
              <textarea
                id={`${idPrefix}-cat-food-made`}
                rows={2}
                value={state.howItsMade || ''}
                onChange={(e) => onChangeField('howItsMade', e.target.value)}
                placeholder="Describe traditional preparation..."
                className={`${inputCls} min-h-[72px]`}
              />
            </div>
            {renderImageInput('/images/food/dhuska-pan jharkhand.png or https://...', state, onChangeField)}
          </div>
        );

      case 'flashcards':
        return (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label htmlFor={`${idPrefix}-cat-fc-lang`} className={labelCls}>Language *</label>
              <select
                id={`${idPrefix}-cat-fc-lang`}
                value={state.language || 'Santali'}
                onChange={(e) => onChangeField('language', e.target.value)}
                className={inputCls}
              >
                {FLASHCARD_LANGUAGES.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-fc-word`} className={labelCls}>Tribal Word / Phrase *</label>
              <input
                id={`${idPrefix}-cat-fc-word`}
                type="text"
                required
                value={state.word || ''}
                onChange={(e) => onChangeField('word', e.target.value)}
                placeholder="e.g. Sarhul"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-fc-meaning`} className={labelCls}>English Meaning *</label>
              <input
                id={`${idPrefix}-cat-fc-meaning`}
                type="text"
                required
                value={state.meaning || ''}
                onChange={(e) => onChangeField('meaning', e.target.value)}
                placeholder="e.g. Spring Blossom Festival"
                className={inputCls}
              />
            </div>
          </div>
        );

      case 'festivals':
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${idPrefix}-cat-fest-name`} className={labelCls}>Festival Name *</label>
              <input
                id={`${idPrefix}-cat-fest-name`}
                type="text"
                required
                value={state.name || ''}
                onChange={(e) => onChangeField('name', e.target.value)}
                placeholder="e.g. Mage Porob"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-fest-emoji`} className={labelCls}>Emoji Icon</label>
              <input
                id={`${idPrefix}-cat-fest-emoji`}
                type="text"
                value={state.emoji || ''}
                onChange={(e) => onChangeField('emoji', e.target.value)}
                placeholder="🥁"
                className={inputCls}
              />
            </div>
          </div>
        );

      case 'sacred_symbols':
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${idPrefix}-cat-sym-tribe`} className={labelCls}>Tribe *</label>
              <input
                id={`${idPrefix}-cat-sym-tribe`}
                type="text"
                required
                value={state.tribe || ''}
                onChange={(e) => onChangeField('tribe', e.target.value)}
                placeholder="e.g. Kharia"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-sym-name`} className={labelCls}>Symbol Name *</label>
              <input
                id={`${idPrefix}-cat-sym-name`}
                type="text"
                required
                value={state.name || ''}
                onChange={(e) => onChangeField('name', e.target.value)}
                placeholder="e.g. Sal Blossom"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-sym-meaning`} className={labelCls}>Sacred Meaning *</label>
              <input
                id={`${idPrefix}-cat-sym-meaning`}
                type="text"
                required
                value={state.meaning || ''}
                onChange={(e) => onChangeField('meaning', e.target.value)}
                placeholder="e.g. Renewal of the forest"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-cat-sym-emoji`} className={labelCls}>Symbol Emblem / Emoji</label>
              <input
                id={`${idPrefix}-cat-sym-emoji`}
                type="text"
                value={state.emoji || ''}
                onChange={(e) => onChangeField('emoji', e.target.value)}
                placeholder="🌿"
                className={inputCls}
              />
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-5">
      {/* Permanent Change Warning Banner */}
      <div className="rounded-2xl bg-red-950/45 border border-red-500/40 p-4 flex items-start gap-3 text-xs sm:text-sm text-red-100">
        <AlertTriangle size={18} className="text-red-400 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold text-red-200">
            Permanent Website Content Management
          </p>
          <p className="mt-0.5 text-red-200/80">
            Every addition, edit, or removal made here permanently updates the live Vanaj website (Marketplace, Tourism Places, Workshops, Dances, Food, Flashcards, Festivals, and Sacred Symbols) for all visitors. Removed items cannot be recovered automatically.
          </p>
        </div>
      </div>

      {tableMissing && (
        <div className="rounded-2xl bg-amber-950/45 border border-amber-500/35 p-4 text-xs text-amber-200 flex items-start gap-3">
          <Layers size={16} className="text-amber-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-amber-100">Local server catalog store active:</span>{' '}
            Changes are saved persistently to the local server catalog file. To synchronize catalog changes through Supabase across cloud deployments, run{' '}
            <code className="bg-black/30 px-1.5 py-0.5 rounded">supabase/site_content_migration.sql</code> in Supabase SQL Editor.
          </div>
        </div>
      )}

      {/* Section Pills */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Website content sections">
        {SECTIONS.map((sec) => {
          const Icon = sec.icon;
          const isActive = activeSection === sec.id;
          const count = (sectionsData[sec.id] || []).length;

          return (
            <button
              key={sec.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleSelectSection(sec.id)}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
                isActive
                  ? 'bg-vanaj-ochre text-[#1A0F08] shadow-md'
                  : 'bg-[#24150B] text-[#FDF0E0]/80 border border-vanaj-ochre/25 hover:bg-vanaj-ochre/15'
              }`}
            >
              <Icon size={15} />
              <span>{sec.label}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] ${
                  isActive
                    ? 'bg-[#1A0F08]/20 text-[#1A0F08]'
                    : 'bg-[#140B05] text-vanaj-ochre'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Controls Bar */}
      <div className="flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
        <div className="flex flex-col sm:flex-row gap-3 flex-1">
          <div className="relative flex-1 min-w-0">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-vanaj-ochre/70" />
            <input
              type="search"
              aria-label={`Search ${sectionMeta.label}`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${sectionMeta.label.toLowerCase()}...`}
              className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] placeholder-[#FDF0E0]/40 text-sm focus:outline-none focus:border-vanaj-ochre"
            />
          </div>

          {sectionMeta.subFilters.length > 1 && (
            <select
              aria-label={`Filter ${sectionMeta.label}`}
              value={subFilter}
              onChange={(e) => setSubFilter(e.target.value)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] text-sm focus:outline-none focus:border-vanaj-ochre"
            >
              {sectionMeta.subFilters.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap gap-2.5">
          <a
            href={sectionMeta.route}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-4 py-2 rounded-xl border border-vanaj-ochre/35 bg-[#24150B] hover:bg-vanaj-ochre/15 text-[#FDF0E0] text-sm font-medium inline-flex items-center gap-2 transition-colors"
          >
            <ExternalLink size={15} />
            View Live Page
          </a>
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-vanaj-ochre hover:bg-[#b58320] text-[#1A0F08] text-sm font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <Plus size={16} />
            {showAddForm ? 'Close Form' : `Add ${sectionMeta.singular}`}
          </button>
        </div>
      </div>

      {/* Add Item Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddSubmit}
          className="rounded-2xl bg-[#24150B] border border-vanaj-ochre/35 p-5 space-y-4 shadow-lg"
        >
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-lg font-heading font-bold text-[#FDF0E0] flex items-center gap-2">
              <Plus size={18} className="text-vanaj-ochre" />
              Add New {sectionMeta.singular} to {sectionMeta.label}
            </h3>
          </div>

          {renderFormFields(formState, updateField, 'add')}

          <div className="rounded-xl bg-amber-950/40 border border-amber-500/35 px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2">
            <AlertTriangle size={15} className="text-amber-400 shrink-0" />
            <span>
              Permanent action: Saving this {sectionMeta.singular.toLowerCase()} will permanently publish it on the live website for all visitors.
            </span>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={isSubmitting || imageProcessing}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-vanaj-ochre hover:bg-[#b58320] text-[#1A0F08] text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
            >
              <Plus size={16} />
              {isSubmitting ? 'Publishing...' : `Permanently Add ${sectionMeta.singular}`}
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-vanaj-ochre/30 bg-[#140B05] hover:bg-white/5 text-[#FDF0E0] text-sm font-semibold transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Items List */}
      {filteredItems.length === 0 ? (
        <div className="rounded-2xl bg-[#24150B] border border-vanaj-ochre/20 p-8 text-center text-[#FDF0E0]/70 text-sm">
          No {sectionMeta.label.toLowerCase()} match your current search or filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const itemId = String(item.id);
            const isConfirming = confirmRemoveId === itemId;
            const isBusy = busyRemoveId === itemId;
            const title = getItemTitle(activeSection, item);
            const subtitle = getItemSubtitle(activeSection, item);

            return (
              <div
                key={itemId}
                data-testid={`catalog-item-${activeSection}-${itemId}`}
                className="rounded-2xl bg-[#24150B] border border-vanaj-ochre/25 p-4 sm:p-5 transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    {item.image ? (
                      <img
                        src={item.image}
                        alt={title}
                        className="w-14 h-14 rounded-xl object-cover border border-vanaj-ochre/25 bg-[#140B05] shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-xl border border-vanaj-ochre/25 bg-[#140B05] flex items-center justify-center text-xl shrink-0">
                        {item.emoji || (activeSection === 'dance' ? '🎬' : '✨')}
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="font-semibold text-[#FDF0E0] text-sm sm:text-base truncate">
                        {title}
                      </div>
                      <div className="text-xs text-vanaj-ochre mt-0.5 break-words">
                        {subtitle}
                      </div>
                      <div className="text-[11px] font-mono text-[#FDF0E0]/45 mt-0.5 truncate">
                        ID: {itemId}
                      </div>
                    </div>
                  </div>

                  {!isConfirming && (
                    <div className="flex flex-wrap items-center gap-2 self-start sm:self-center shrink-0">
                      <button
                        type="button"
                        disabled={isBusy || isSavingEdit}
                        onClick={() =>
                          editingItemId === itemId
                            ? setEditingItemId(null)
                            : handleStartEdit(item)
                        }
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-vanaj-ochre/15 hover:bg-vanaj-ochre/25 text-vanaj-ochre border border-vanaj-ochre/35 text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors"
                      >
                        <Pencil size={15} />
                        {editingItemId === itemId ? 'Close Editor' : 'Edit'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setEditingItemId(null);
                          setConfirmRemoveId(itemId);
                        }}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors"
                      >
                        <Trash2 size={15} />
                        Remove
                      </button>
                    </div>
                  )}
                </div>

                {editingItemId === itemId && (
                  <form
                    onSubmit={handleEditSubmit}
                    className="mt-4 pt-4 border-t border-vanaj-ochre/30 space-y-4 bg-[#140B05]/60 rounded-xl p-4"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <h4 className="text-sm font-heading font-bold text-vanaj-ochre flex items-center gap-2">
                        <Pencil size={15} />
                        Edit {sectionMeta.singular}: {title}
                      </h4>
                      <button
                        type="button"
                        onClick={() => setEditingItemId(null)}
                        aria-label="Close editor"
                        className="p-1.5 rounded-lg text-[#FDF0E0]/60 hover:text-white hover:bg-white/10 transition-colors"
                      >
                        <X size={16} />
                      </button>
                    </div>

                    {renderFormFields(editFormState, updateEditField, `edit-${itemId}`)}

                    <div className="flex flex-wrap gap-3 pt-1">
                      <button
                        type="submit"
                        disabled={isSavingEdit || imageProcessing}
                        className="min-h-[44px] px-5 py-2.5 rounded-xl bg-vanaj-ochre hover:bg-[#b58320] text-[#1A0F08] text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
                      >
                        <Save size={16} />
                        {isSavingEdit ? 'Saving Changes...' : 'Save Changes'}
                      </button>
                      <button
                        type="button"
                        disabled={isSavingEdit}
                        onClick={() => setEditingItemId(null)}
                        className="min-h-[44px] px-4 py-2.5 rounded-xl border border-vanaj-ochre/30 bg-[#140B05] hover:bg-white/5 text-[#FDF0E0] text-sm font-semibold transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                {isConfirming && (
                  <div className="mt-4 pt-3 border-t border-red-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-red-950/45 rounded-xl p-3.5">
                    <div className="flex items-start gap-2.5 text-xs text-red-100">
                      <AlertTriangle size={17} className="text-red-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold text-red-200 uppercase tracking-wider text-[11px]">
                          Warning: Permanent Deletion
                        </p>
                        <p className="mt-0.5">
                          Removing <span className="font-semibold text-white">"{title}"</span> from {sectionMeta.label} is permanent and cannot be undone. It will be removed from the live website for all visitors.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleConfirmRemove(itemId)}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                      >
                        {isBusy ? 'Removing...' : 'Yes, Permanently Remove'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmRemoveId(null)}
                        className="min-h-[44px] px-4 py-2 rounded-xl border border-vanaj-ochre/30 bg-[#140B05] hover:bg-white/5 text-[#FDF0E0] text-xs font-semibold transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default CatalogTab;
