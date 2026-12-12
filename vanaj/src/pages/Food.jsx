import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, MapPin, Leaf, ChefHat, Calendar, Users, Heart } from 'lucide-react';
import { getItemLikes, toggleItemLike } from '../utils/storage';
import { useCatalogSection } from '../services/catalogService';
import FeedbackSection from '../components/shared/FeedbackSection';

const heroMessages = [
  {
    text: "Taste the Forest 🌿",
    className: "font-heading text-4xl md:text-5xl font-bold text-vanaj-red"
  },
  {
    text: "Food is Culture, Culture is Life",
    className: "font-body text-2xl md:text-3xl font-light italic text-vanaj-red"
  },
  {
    text: "From Jharkhand's Tribal Hearth to Your Heart",
    className: "font-heading text-3xl md:text-4xl font-medium text-vanaj-red"
  },
  {
    text: "Discover Flavours Untouched by Time",
    className: "font-body text-2xl md:text-3xl font-thin tracking-widest text-vanaj-red"
  }
];

const PRESET_TRIBES = ['All', 'Santhali', 'Ho', 'Oraon', 'Munda', 'Kharia', 'Pan Jharkhand'];

export default function Food() {
  const [searchParams] = useSearchParams();
  const { items: foodData } = useCatalogSection('food');
  const foodDataRef = React.useRef(foodData);
  useEffect(() => {
    foodDataRef.current = foodData;
  }, [foodData]);
  const [selectedFood, setSelectedFood] = useState(null);
  const [selectedTribe, setSelectedTribe] = useState('All');
  const [foodLikes, setFoodLikes] = useState(() => getItemLikes('food'));

  const TRIBES = React.useMemo(() => {
    const extra = foodData
      .map((f) => String(f.tribe || '').trim())
      .filter((tr) => tr && !PRESET_TRIBES.some((p) => tr.toLowerCase().includes(p.toLowerCase())));
    return [...PRESET_TRIBES, ...Array.from(new Set(extra))];
  }, [foodData]);

  const handleToggleFoodLike = (foodId) => {
    toggleItemLike('food', foodId, 36);
    setFoodLikes(getItemLikes('food'));
  };
  const [currentMessageIndex, setCurrentMessageIndex] = useState(0);

  useEffect(() => {
    // Process pending actions from sessionStorage
    try {
      const rawPending = sessionStorage.getItem('vanaj_pending_action');
      if (rawPending) {
        const pending = JSON.parse(rawPending);
        if (pending && (pending.type === 'FILTER_FOOD_TRIBE' || pending.tribe)) {
          const tribeTarget = pending.tribe || 'Santhali';
          const matchTribe = TRIBES.find(t => t.toLowerCase() === tribeTarget.toLowerCase()) || tribeTarget;
          setSelectedTribe(matchTribe);
          sessionStorage.removeItem('vanaj_pending_action');
        } else if (pending && (pending.type === 'SELECT_FOOD' || pending.dish)) {
          const clean = (pending.dish || '').toLowerCase().trim();
          const matched = foodData.find(f => 
            f.name.toLowerCase().includes(clean) || clean.includes(f.name.toLowerCase())
          );
          if (matched) {
            setSelectedFood(matched);
          }
          sessionStorage.removeItem('vanaj_pending_action');
        }
      }
    } catch (e) {
      console.warn('Error reading pending food action:', e);
    }

    const tribeParam = searchParams.get('tribe');
    if (tribeParam) {
      const matchTribe = TRIBES.find(t => t.toLowerCase() === tribeParam.toLowerCase()) || tribeParam;
      setSelectedTribe(matchTribe);
    }

    const dishParam = searchParams.get('dish') || searchParams.get('recipe') || searchParams.get('food');
    if (dishParam) {
      const clean = dishParam.toLowerCase().trim();
      const matched = foodData.find(f => 
        f.name.toLowerCase().includes(clean) || clean.includes(f.name.toLowerCase())
      );
      if (matched) {
        setSelectedFood(matched);
      }
    }
  }, [searchParams, foodData, TRIBES]);

  useEffect(() => {
    const handleVoiceSelectDish = (e) => {
      const dish = e.detail?.dish;
      if (dish) {
        const clean = dish.toLowerCase().trim();
        const matched = foodDataRef.current.find(f => 
          f.name.toLowerCase().includes(clean) || clean.includes(f.name.toLowerCase())
        );
        if (matched) {
          setSelectedFood(matched);
        }
      }
    };

    const handleVoiceFilterTribe = (e) => {
      const tribe = e.detail?.tribe;
      if (tribe) {
        const matchTribe = TRIBES.find(t => t.toLowerCase() === tribe.toLowerCase()) || tribe;
        setSelectedTribe(matchTribe);
      }
    };

    window.addEventListener('vanaj:select-dish', handleVoiceSelectDish);
    window.addEventListener('vanaj:food-filter-tribe', handleVoiceFilterTribe);

    return () => {
      window.removeEventListener('vanaj:select-dish', handleVoiceSelectDish);
      window.removeEventListener('vanaj:food-filter-tribe', handleVoiceFilterTribe);
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentMessageIndex((prev) => (prev + 1) % heroMessages.length);
    }, 3000);
    return () => clearInterval(timer);
  }, []);

  const displayedFood = foodData.filter((food) => {
    if (selectedTribe === 'All') return true;
    return food.tribe.toLowerCase().includes(selectedTribe.toLowerCase());
  });

  return (
    <div className="min-h-screen bg-vanaj-cream pt-24 pb-16 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-12">
          <div className="min-h-[100px] md:min-h-[60px] flex flex-col justify-center items-center mb-4">
            <AnimatePresence mode="wait">
              <motion.h1
                key={currentMessageIndex}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.8 }}
                className={heroMessages[currentMessageIndex].className}
              >
                {heroMessages[currentMessageIndex].text}
              </motion.h1>
            </AnimatePresence>
          </div>
          <p className="text-lg text-vanaj-dark max-w-2xl mx-auto font-body mb-8">
            Discover the rich, earthy, and vibrant culinary traditions of Jharkhand's indigenous tribes. Every dish tells a story of harmony with nature.
          </p>

          {/* Tribe Filter Tabs */}
          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 max-w-3xl mx-auto mb-6">
            {TRIBES.map((tribe) => (
              <button
                key={tribe}
                id={`tribe-filter-${tribe.toLowerCase().replace(/[\s/]+/g, '-')}`}
                type="button"
                onClick={() => setSelectedTribe(tribe)}
                className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold tracking-wide transition-all border ${
                  selectedTribe.toLowerCase() === tribe.toLowerCase()
                    ? 'bg-vanaj-red text-white border-vanaj-red shadow-md scale-105'
                    : 'bg-white/80 hover:bg-white text-stone-700 border-stone-200 hover:border-stone-300'
                }`}
              >
                {tribe === 'All' ? 'All Tribes' : `${tribe} Tribe`}
              </button>
            ))}
          </div>
          {selectedTribe !== 'All' && (
            <p className="text-xs text-stone-500 italic">
              Showing dishes from <strong className="text-vanaj-red">{selectedTribe}</strong> ({displayedFood.length} found)
            </p>
          )}
        </div>

        {displayedFood.length === 0 ? (
          <div className="text-center py-16 bg-white/60 rounded-3xl border border-stone-200">
            <h3 className="text-xl font-heading font-bold text-stone-800 mb-2">No dishes found</h3>
            <p className="text-stone-500 text-sm mb-4">No culinary items currently tagged under {selectedTribe}.</p>
            <button
              onClick={() => setSelectedTribe('All')}
              className="px-5 py-2 rounded-full bg-vanaj-red text-white text-xs font-semibold hover:bg-red-800 transition-colors"
            >
              Reset to All Tribes
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8">
            {displayedFood.map((food) => (
              <motion.div
                key={food.id}
                layoutId={`card-${food.id}`}
                onClick={() => setSelectedFood(food)}
                className="group relative h-80 rounded-2xl overflow-hidden cursor-pointer shadow-lg hover:shadow-xl transition-shadow duration-300 bg-vanaj-dark-cream"
                whileHover={{ y: -5 }}
              >
                {/* Image with zoom effect on hover */}
                <motion.img
                  layoutId={`image-${food.id}`}
                  src={food.image}
                  alt={food.name}
                  className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                  onError={() => {
                    console.error("Image failed to load:", food.image);
                  }}
                />
                
                {/* Warm Gradient Overlay */}
                <div className="absolute inset-0 bg-gradient-to-t from-vanaj-very-dark/90 via-vanaj-dark/40 to-transparent opacity-80 group-hover:opacity-90 transition-opacity duration-300"></div>
                
                {/* Tribe Badge */}
                <div className="absolute top-4 left-4 bg-vanaj-ochre/90 backdrop-blur-sm text-vanaj-very-dark px-3 py-1 rounded-full text-xs font-bold font-body uppercase tracking-wider shadow-md">
                  {food.tribe}
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleFoodLike(food.id);
                  }}
                  className={`absolute top-4 right-4 z-20 flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold shadow-md transition-all active:scale-95 ${
                    foodLikes[food.id]?.liked
                      ? 'bg-vanaj-red text-white shadow-red-900/30'
                      : 'bg-vanaj-cream/90 text-vanaj-dark hover:bg-white'
                  }`}
                  title="Like dish"
                >
                <Heart size={13} className={foodLikes[food.id]?.liked ? 'fill-current text-white' : ''} />
                <span>{foodLikes[food.id]?.count ?? 36}</span>
              </button>

              {/* Content at Bottom */}
              <div className="absolute bottom-0 left-0 right-0 p-6 transform translate-y-2 group-hover:translate-y-0 transition-transform duration-300">
                <motion.h3 
                  layoutId={`title-${food.id}`}
                  className="text-2xl font-heading font-bold text-vanaj-cream mb-1"
                >
                  {food.name}
                </motion.h3>
                {/* Warm overlay tribe name text (shows more prominently on hover) */}
                <p className="text-vanaj-ochre font-body text-sm font-medium opacity-0 group-hover:opacity-100 transition-opacity duration-300 delay-100 flex items-center gap-1">
                  <Users size={14} /> {food.tribe} Origin
                </p>
              </div>
            </motion.div>
          ))}
        </div>
        )}
      </div>

      {/* Culinary Feedback & Tasting Impressions Section */}
      <FeedbackSection vertical="food" theme="light" />

      {/* Expanded Detail Modal */}
      <AnimatePresence>
        {selectedFood && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-vanaj-very-dark/80 backdrop-blur-sm z-40"
              onClick={() => setSelectedFood(null)}
            />
            <div className="fixed inset-0 flex items-center justify-center p-4 sm:p-6 md:p-12 z-50 pointer-events-none">
              <motion.div
                layoutId={`card-${selectedFood.id}`}
                className="bg-vanaj-cream w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-3xl shadow-2xl pointer-events-auto flex flex-col md:flex-row relative"
              >
                <button
                  onClick={() => setSelectedFood(null)}
                  className="absolute top-4 right-4 z-10 bg-vanaj-cream/80 backdrop-blur text-vanaj-dark hover:bg-vanaj-ochre hover:text-vanaj-cream p-2 rounded-full transition-colors shadow-sm"
                >
                  <X size={24} />
                </button>

                <motion.div className="md:w-1/2 h-64 md:h-auto relative" layoutId={`image-container-${selectedFood.id}`}>
                  <motion.img
                    layoutId={`image-${selectedFood.id}`}
                    src={selectedFood.image}
                    alt={selectedFood.name}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-4 left-4 bg-vanaj-ochre text-vanaj-very-dark px-4 py-1.5 rounded-full text-sm font-bold shadow-md">
                    {selectedFood.tribe}
                  </div>
                </motion.div>

                <div className="md:w-1/2 p-6 sm:p-8 md:p-10 flex flex-col justify-center">
                  <div className="flex items-center justify-between gap-4 mb-6">
                    <motion.h2 
                      layoutId={`title-${selectedFood.id}`}
                      className="text-3xl sm:text-4xl font-heading font-bold text-vanaj-red"
                    >
                      {selectedFood.name}
                    </motion.h2>
                    <button
                      type="button"
                      onClick={() => handleToggleFoodLike(selectedFood.id)}
                      className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border transition-all active:scale-95 ${
                        foodLikes[selectedFood.id]?.liked
                          ? 'bg-vanaj-red text-white border-vanaj-red shadow-md'
                          : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                      }`}
                    >
                      <Heart size={15} className={foodLikes[selectedFood.id]?.liked ? 'fill-current text-white' : 'text-vanaj-red'} />
                      <span>{foodLikes[selectedFood.id]?.liked ? 'Liked' : 'Like Dish'} ({foodLikes[selectedFood.id]?.count ?? 36})</span>
                    </button>
                  </div>

                  <div className="space-y-6 font-body text-vanaj-dark">
                    <div className="flex items-start gap-3">
                      <Leaf className="text-vanaj-green shrink-0 mt-1" size={20} />
                      <div>
                        <h4 className="font-bold text-sm uppercase tracking-wide text-vanaj-green">Ingredients</h4>
                        <p className="mt-1">{selectedFood.ingredients}</p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <ChefHat className="text-vanaj-ochre shrink-0 mt-1" size={20} />
                      <div>
                        <h4 className="font-bold text-sm uppercase tracking-wide text-vanaj-ochre">How it's made</h4>
                        <p className="mt-1 leading-relaxed">{selectedFood.howItsMade}</p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <Calendar className="text-vanaj-red shrink-0 mt-1" size={20} />
                      <div>
                        <h4 className="font-bold text-sm uppercase tracking-wide text-vanaj-red">Best Season</h4>
                        <p className="mt-1">{selectedFood.season}</p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <MapPin className="text-vanaj-green shrink-0 mt-1" size={20} />
                      <div>
                        <h4 className="font-bold text-sm uppercase tracking-wide text-vanaj-green">Region</h4>
                        <p className="mt-1">{selectedFood.district}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            </div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
