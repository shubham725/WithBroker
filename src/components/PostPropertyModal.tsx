import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Loader2,
  Lock,
  Send,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { WHATSAPP_NUMBER_DISPLAY, WITHBROKER_LOGO_URL } from '../data/properties';
import { submitPublicProperty } from '../lib/firestoreRepo';
import {
  FurnishingStatus,
  PropertySubmissionInput,
  PropertyType,
  SubmissionValidationErrors,
} from '../types/property';
import {
  buildPropertySubmissionWhatsAppUrl,
  formatINR,
  generateAutoPropertyDescription,
  validateSubmissionForm,
} from '../utils/propertyLogic';
import {
  MAX_VIDEO_COUNT,
  VIDEO_FILE_ACCEPT,
  formatFileSize,
  validateVideoFileMeta,
} from '../utils/videoMedia';
import { LocationPickerField } from './LocationPickerField';
import { WhatsAppIcon } from './WhatsAppButton';
import { pushDataLayerEvent, trackAnalyticsEvent } from '../lib/analyticsTracker';

interface PostPropertyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmitted?: () => void;
  onSwitchToRoommateForm?: () => void;
  ownerOnly?: boolean;
  standalone?: boolean;
}

type WizardStep = 1 | 2 | 3;

const WIZARD_STEPS: Array<{ id: WizardStep; title: string; shortLabel: string }> = [
  { id: 1, title: 'Property Details', shortLabel: 'Details' },
  { id: 2, title: 'Photos & Amenities', shortLabel: 'Photos' },
  { id: 3, title: 'Contact & Submit', shortLabel: 'Contact' },
];

const PROPERTY_TYPES: PropertyType[] = ['1RK', '1BHK', '2BHK', '3BHK'];

const FURNISHING_TYPES: FurnishingStatus[] = [
  'Unfurnished',
  'Semi-Furnished',
  'Fully Furnished',
];

const FACILITY_CHOICES = [
  '24 Hours Water',
  'Electricity',
  'Two-Wheeler Parking',
  'Car Parking',
  'Lift',
  'Modular Kitchen',
  'Balcony',
  'Bachelors Allowed',
  'Family Allowed',
  'Security / CCTV',
];

const FIELD_CLASS =
  'mt-1.5 h-11 w-full rounded-xl border border-[#181627]/10 bg-[#F8F7FA] px-3.5 text-base text-[#090A14] placeholder:text-[#8A8C9B] transition-colors hover:bg-[#F1EEF7] focus:border-[#6D28D9] focus:bg-white focus:outline-none sm:text-sm';

const INITIAL_FORM_STATE: PropertySubmissionInput = {
  name: '',
  mobile: '',
  whatsapp: '',
  submitterRole: 'Owner',
  propertyType: '1BHK',
  location: '',
  lat: null,
  lng: null,
  locationSource: 'manual',
  societyName: '',
  monthlyRent: '',
  securityDeposit: '',
  brokerageAmount: '0',
  furnishingStatus: 'Unfurnished',
  availableFrom: new Date().toISOString().split('T')[0],
  bathrooms: '1',
  balconies: '1',
  floorNumber: '',
  totalFloors: '',
  carpetArea: '',
  description: '',
  facilities: ['24 Hours Water', 'Electricity'],
  photoNames: [],
  videoNames: [],
};

interface SelectedPhotoItem {
  file: File;
  previewUrl: string;
}

interface SelectedVideoItem {
  file: File;
  previewUrl: string;
}

interface SubmissionSuccess {
  propertyCode: string;
  submittedAt: string;
  photoCount: number;
  videoCount: number;
  whatsAppUrl: string;
  submitterName: string;
}

const STEP_1_ERROR_KEYS: Array<keyof SubmissionValidationErrors> = [
  'propertyType',
  'location',
  'availableFrom',
  'monthlyRent',
  'securityDeposit',
  'brokerageAmount',
];

const STEP_2_ERROR_KEYS: Array<keyof SubmissionValidationErrors> = [
  'photos',
  'videos',
  'description',
  'bathrooms',
];

export const PostPropertyModal: React.FC<PostPropertyModalProps> = ({
  isOpen,
  onClose,
  onSubmitted,
  onSwitchToRoommateForm,
  ownerOnly = false,
  standalone = false,
}) => {
  const [step, setStep] = useState<WizardStep>(1);
  const [form, setForm] = useState<PropertySubmissionInput>({
    ...INITIAL_FORM_STATE,
    submitterRole: 'Owner',
  });
  const [sameAsMobile, setSameAsMobile] = useState(true);
  const [consentAccepted, setConsentAccepted] = useState(true);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [descriptionEdited, setDescriptionEdited] = useState(false);
  const [showMoreSpecs, setShowMoreSpecs] = useState(false);
  const [selectedPhotos, setSelectedPhotos] = useState<SelectedPhotoItem[]>([]);
  const [selectedVideos, setSelectedVideos] = useState<SelectedVideoItem[]>([]);
  const [errors, setErrors] = useState<SubmissionValidationErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittingStage, setSubmittingStage] = useState('Submitting Property...');
  const [successInfo, setSuccessInfo] = useState<SubmissionSuccess | null>(null);

  const overlayScrollRef = useRef<HTMLDivElement | null>(null);
  const desktopBodyRef = useRef<HTMLDivElement | null>(null);
  const previewUrlsRef = useRef<Set<string>>(new Set());
  const trackedStartRef = useRef(false);

  const autoDescription = useMemo(
    () => generateAutoPropertyDescription(form),
    [
      form.propertyType,
      form.furnishingStatus,
      form.location,
      form.societyName,
      form.monthlyRent,
      form.securityDeposit,
      form.brokerageAmount,
      form.bathrooms,
      form.balconies,
      form.floorNumber,
      form.totalFloors,
      form.carpetArea,
      form.availableFrom,
      form.facilities,
    ]
  );

  const displayedDescription = descriptionEdited ? form.description : autoDescription;

  const scrollModalToTop = () => {
    if (standalone && typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    overlayScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    desktopBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!isOpen || standalone || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, standalone]);

  useEffect(() => {
    if (!isOpen || standalone) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, standalone, onClose, submitting]);

  useEffect(() => {
    const urls = previewUrlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      trackedStartRef.current = false;
      return;
    }
    if (trackedStartRef.current) return;
    trackedStartRef.current = true;
    void trackAnalyticsEvent('property_submission_started', {
      pagePath: standalone ? '/owner-add-property' : undefined,
      channel: ownerOnly ? 'owner_form' : 'property_modal',
    });
    pushDataLayerEvent('owner_form_start', {
      form_type: ownerOnly ? 'owner_standalone' : 'property_modal',
    });
  }, [isOpen, standalone, ownerOnly]);

  if (!isOpen) return null;

  const toggleFacility = (facility: string) => {
    setForm((prev) => {
      const exists = prev.facilities.includes(facility);
      return {
        ...prev,
        facilities: exists
          ? prev.facilities.filter((f) => f !== facility)
          : [...prev.facilities, facility],
      };
    });
  };

  const handleMobileChange = (value: string) => {
    setForm((prev) => ({
      ...prev,
      mobile: value,
      whatsapp: sameAsMobile ? value : prev.whatsapp,
    }));
  };

  const handleSameAsMobileToggle = (checked: boolean) => {
    setSameAsMobile(checked);
    if (checked) {
      setForm((prev) => ({ ...prev, whatsapp: prev.mobile }));
    }
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const incoming = Array.from(files);
    const nextPhotos: SelectedPhotoItem[] = [...selectedPhotos];
    let photoErr: string | undefined;

    for (const file of incoming) {
      if (nextPhotos.length >= 8) {
        photoErr = 'Maximum 8 photos allowed per property.';
        break;
      }
      if (file.type && !file.type.startsWith('image/')) {
        photoErr = 'Please select valid image photos (JPG, PNG, or WebP).';
        continue;
      }
      if (file.size > 15 * 1024 * 1024) {
        photoErr = `"${file.name}" is larger than 15 MB. Please choose a smaller photo.`;
        continue;
      }
      const previewUrl = URL.createObjectURL(file);
      previewUrlsRef.current.add(previewUrl);
      nextPhotos.push({ file, previewUrl });
    }

    setErrors((prev) => ({ ...prev, photos: photoErr }));
    setSelectedPhotos(nextPhotos);
    setForm((prev) => ({
      ...prev,
      photoNames: nextPhotos.map((p) => p.file.name),
    }));
    e.target.value = '';
  };

  const removePhoto = (index: number) => {
    setSelectedPhotos((prev) => {
      const target = prev[index];
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        previewUrlsRef.current.delete(target.previewUrl);
      }
      const updated = prev.filter((_, idx) => idx !== index);
      setForm((f) => ({ ...f, photoNames: updated.map((p) => p.file.name) }));
      return updated;
    });
    setErrors((prev) => ({ ...prev, photos: undefined }));
  };

  const clearPhotos = () => {
    selectedPhotos.forEach((item) => {
      URL.revokeObjectURL(item.previewUrl);
      previewUrlsRef.current.delete(item.previewUrl);
    });
    setSelectedPhotos([]);
    setForm((prev) => ({ ...prev, photoNames: [] }));
    setErrors((prev) => ({ ...prev, photos: undefined }));
  };

  const handleVideoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const incoming = Array.from(files);
    const nextVideos: SelectedVideoItem[] = [...selectedVideos];
    let videoErr: string | undefined;

    for (const file of incoming) {
      if (nextVideos.length >= MAX_VIDEO_COUNT) {
        videoErr = `Maximum ${MAX_VIDEO_COUNT} videos allowed per property.`;
        break;
      }
      const check = validateVideoFileMeta({
        name: file.name,
        type: file.type,
        size: file.size,
      });
      if (!check.valid) {
        videoErr = check.error;
        continue;
      }
      const previewUrl = URL.createObjectURL(file);
      previewUrlsRef.current.add(previewUrl);
      nextVideos.push({ file, previewUrl });
    }

    setErrors((prev) => ({ ...prev, videos: videoErr }));
    setSelectedVideos(nextVideos);
    setForm((prev) => ({
      ...prev,
      videoNames: nextVideos.map((v) => v.file.name),
    }));
    e.target.value = '';
  };

  const removeVideo = (index: number) => {
    setSelectedVideos((prev) => {
      const target = prev[index];
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        previewUrlsRef.current.delete(target.previewUrl);
      }
      const updated = prev.filter((_, idx) => idx !== index);
      setForm((f) => ({ ...f, videoNames: updated.map((v) => v.file.name) }));
      return updated;
    });
    setErrors((prev) => ({ ...prev, videos: undefined }));
  };

  const clearVideos = () => {
    selectedVideos.forEach((item) => {
      URL.revokeObjectURL(item.previewUrl);
      previewUrlsRef.current.delete(item.previewUrl);
    });
    setSelectedVideos([]);
    setForm((prev) => ({ ...prev, videoNames: [] }));
    setErrors((prev) => ({ ...prev, videos: undefined }));
  };

  const buildNormalizedInput = (): PropertySubmissionInput => {
    const finalDesc =
      descriptionEdited && form.description.trim().length >= 10
        ? form.description.trim()
        : autoDescription;
    return {
      ...form,
      submitterRole: ownerOnly ? 'Owner' : form.submitterRole,
      whatsapp: sameAsMobile ? form.mobile : form.whatsapp,
      description: finalDesc,
    };
  };

  const validateCurrentStep = (targetStep: WizardStep): boolean => {
    const fullErrors = validateSubmissionForm(buildNormalizedInput());
    if (targetStep === 1) {
      const stepErrors: SubmissionValidationErrors = {};
      STEP_1_ERROR_KEYS.forEach((k) => {
        if (fullErrors[k]) stepErrors[k] = fullErrors[k];
      });
      setErrors((prev) => {
        const cleaned = { ...prev };
        STEP_1_ERROR_KEYS.forEach((k) => delete cleaned[k]);
        return { ...cleaned, ...stepErrors };
      });
      if (Object.keys(stepErrors).length > 0) {
        scrollModalToTop();
        return false;
      }
      return true;
    }

    if (targetStep === 2) {
      const stepErrors: SubmissionValidationErrors = {};
      STEP_2_ERROR_KEYS.forEach((k) => {
        if (fullErrors[k]) stepErrors[k] = fullErrors[k];
      });
      setErrors((prev) => {
        const cleaned = { ...prev };
        STEP_2_ERROR_KEYS.forEach((k) => delete cleaned[k]);
        return { ...cleaned, ...stepErrors };
      });
      if (Object.keys(stepErrors).length > 0) {
        return false;
      }
      return true;
    }

    return true;
  };

  const handleNextStep = () => {
    if (step === 1) {
      if (!validateCurrentStep(1)) return;
      setStep(2);
      scrollModalToTop();
      return;
    }
    if (step === 2) {
      if (!validateCurrentStep(2)) return;
      setStep(3);
      scrollModalToTop();
    }
  };

  const handlePrevStep = () => {
    if (step === 3) setStep(2);
    else if (step === 2) setStep(1);
    scrollModalToTop();
  };

  const handleJumpToStep = (target: WizardStep) => {
    if (target === step) return;
    if (target < step) {
      setStep(target);
      scrollModalToTop();
      return;
    }
    if (step === 1 && !validateCurrentStep(1)) return;
    if (target === 3 && !validateCurrentStep(2)) return;
    setStep(target);
    scrollModalToTop();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setConsentError(null);

    const normalizedInput = buildNormalizedInput();
    const validationErrors = validateSubmissionForm(normalizedInput);
    setErrors(validationErrors);

    if (Object.keys(validationErrors).length > 0) {
      const hasStep1 = STEP_1_ERROR_KEYS.some((k) => Boolean(validationErrors[k]));
      const hasStep2 = STEP_2_ERROR_KEYS.some((k) => Boolean(validationErrors[k]));
      if (hasStep1) setStep(1);
      else if (hasStep2) setStep(2);
      else setStep(3);
      window.requestAnimationFrame(scrollModalToTop);
      return;
    }

    if (!consentAccepted) {
      setConsentError('Please confirm that you agree to WithBroker listing verification.');
      return;
    }

    setSubmitting(true);
    setSubmittingStage(
      selectedPhotos.length > 0
        ? `Preparing ${selectedPhotos.length} photo${selectedPhotos.length === 1 ? '' : 's'}...`
        : selectedVideos.length > 0
          ? `Preparing ${selectedVideos.length} video${selectedVideos.length === 1 ? '' : 's'}...`
          : 'Saving property listing...'
    );
    try {
      const result = await submitPublicProperty(
        normalizedInput,
        selectedPhotos.map((item) => item.file),
        (stage) => setSubmittingStage(stage),
        selectedVideos.map((item) => item.file)
      );

      const waUrl = buildPropertySubmissionWhatsAppUrl(normalizedInput, result.propertyCode);
      setSuccessInfo({
        propertyCode: result.propertyCode,
        submittedAt: result.submittedAt,
        photoCount: result.photoCount,
        videoCount: result.videoCount,
        whatsAppUrl: waUrl,
        submitterName: normalizedInput.name.trim(),
      });
      void trackAnalyticsEvent('property_submission_completed', {
        propertyCode: result.propertyCode,
        propertyType: normalizedInput.propertyType,
        channel: ownerOnly ? 'owner_form' : 'property_modal',
      });
      pushDataLayerEvent('owner_form_submit_success', {
        property_code: result.propertyCode,
        property_type: normalizedInput.propertyType,
        form_type: ownerOnly ? 'owner_standalone' : 'property_modal',
      });
      onSubmitted?.();
      window.requestAnimationFrame(scrollModalToTop);
    } catch (err: unknown) {
      const msg = (err as Error)?.message || '';
      if (
        msg.includes('Please wait') ||
        msg.includes('Photo "') ||
        msg.includes('Video "') ||
        msg.includes('video')
      ) {
        setServerError(msg);
      } else {
        setServerError(
          'Could not save your submission right now. Please check all required fields and try again.'
        );
      }
      window.requestAnimationFrame(scrollModalToTop);
    } finally {
      setSubmitting(false);
      setSubmittingStage('Submitting Property...');
    }
  };

  const handleResetSubmission = () => {
    clearPhotos();
    clearVideos();
    setForm(INITIAL_FORM_STATE);
    setStep(1);
    setSameAsMobile(true);
    setConsentAccepted(true);
    setConsentError(null);
    setDescriptionEdited(false);
    setShowMoreSpecs(false);
    setErrors({});
    setServerError(null);
    setSuccessInfo(null);
  };

  const activeStepErrors = Object.values(errors).filter(Boolean).length;

  const formHeader = standalone ? (
    <header className="sticky top-0 z-30 border-b border-[#090A14]/8 bg-white/95 backdrop-blur-xs">
      <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <img
            src={WITHBROKER_LOGO_URL}
            alt="WithBroker"
            className="h-8 w-auto shrink-0 object-contain sm:h-9"
          />
          <div className="hidden min-w-0 sm:block">
            <h1
              id="post-property-modal-title"
              className="truncate font-display text-base font-bold text-[#090A14]"
            >
              List Your Flat (Owners Only)
            </h1>
            <p className="truncate text-xs text-[#5C5E6B]">Free listing · 3 quick steps</p>
          </div>
        </div>

        <button
          type="button"
          disabled={submitting}
          onClick={onClose}
          className="inline-flex h-9 shrink-0 items-center justify-center rounded-xl border border-[#090A14]/14 bg-white px-3.5 text-xs font-semibold text-[#090A14] transition-colors hover:border-[#6D28D9] hover:text-[#6D28D9] disabled:opacity-50"
        >
          View Website
        </button>
      </div>
    </header>
  ) : (
    <div className="sticky top-0 z-30 flex shrink-0 items-start justify-between gap-3 border-b border-[#090A14]/8 bg-white px-5 py-4 sm:static sm:px-6">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h2
            id="post-property-modal-title"
            className="truncate font-display text-lg font-extrabold tracking-[-0.015em] text-[#181627] sm:text-xl"
          >
            List Your Property
          </h2>
          <span className="rounded bg-[#F4B52B] px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-[#181627] uppercase">
            Free
          </span>
        </div>
        <p className="mt-0.5 text-xs text-[#5C5E6B]">
          Step {step} of 3 · {WIZARD_STEPS[step - 1].title}
        </p>
      </div>

      <button
        type="button"
        disabled={submitting}
        onClick={onClose}
        aria-label="Close post flat modal"
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#5C5E6B] transition-colors hover:bg-[#F4F4F7] hover:text-[#090A14] disabled:opacity-50"
      >
        <X className="h-5 w-5" />
      </button>
    </div>
  );

  const outerWrapperClass = standalone
    ? 'min-h-screen w-full bg-[#F8F6FC] text-[#181627]'
    : 'fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-white sm:flex sm:items-center sm:justify-center sm:overflow-hidden sm:bg-[#181627]/55 sm:p-5 sm:backdrop-blur-xs';

  const cardWrapperClass = standalone
    ? 'flex min-h-screen w-full flex-col bg-[#F8F6FC]'
    : 'relative flex min-h-full w-full flex-col bg-white sm:min-h-0 sm:max-h-[92vh] sm:max-w-2xl sm:overflow-hidden sm:rounded-2xl sm:bg-white sm:shadow-2xl';

  const bodyWrapperClass = standalone
    ? 'mx-auto w-full max-w-2xl flex-1 px-4 py-6 pb-10 sm:px-6'
    : 'flex-1 bg-white px-5 py-5 pb-6 sm:min-h-0 sm:overflow-y-auto sm:overscroll-contain sm:px-6 sm:py-5';

  const numericRent = Number(form.monthlyRent) || 0;
  const numericDeposit = Number(form.securityDeposit) || 0;
  const numericBrokerage = Number(form.brokerageAmount) || 0;

  return (
    <div
      ref={overlayScrollRef}
      role={standalone ? 'main' : 'dialog'}
      aria-modal={standalone ? undefined : true}
      aria-labelledby="post-property-modal-title"
      className={outerWrapperClass}
      onClick={() => {
        if (!standalone && !submitting) onClose();
      }}
    >
      <div
        className={cardWrapperClass}
        onClick={(e) => {
          if (!standalone) e.stopPropagation();
        }}
      >
        {formHeader}

        {/* 3-Step Wizard Progress Header */}
        {!successInfo && (
          <div className="border-b border-[#181627]/[0.07] bg-[#F8F7FA] px-5 py-3 sm:px-6">
            <div className={standalone ? 'mx-auto max-w-2xl' : ''}>
              <ol className="grid grid-cols-3 gap-2" aria-label="Submission progress">
                {WIZARD_STEPS.map((item) => {
                  const isCompleted = item.id < step;
                  const isCurrent = item.id === step;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleJumpToStep(item.id)}
                        data-testid={`post-wizard-step-${item.id}`}
                        className="flex w-full items-center gap-2 text-left transition-opacity hover:opacity-90"
                      >
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors ${
                            isCompleted
                              ? 'bg-[#16A34A] text-white'
                              : isCurrent
                                ? 'bg-[#6D28D9] text-white'
                                : 'bg-[#EAE4F5] text-[#665E78]'
                          }`}
                        >
                          {isCompleted ? <Check className="h-3.5 w-3.5" /> : item.id}
                        </span>
                        <span className="min-w-0">
                          <span
                            className={`block truncate text-xs font-bold sm:hidden ${
                              isCurrent ? 'text-[#6D28D9]' : isCompleted ? 'text-[#181627]' : 'text-[#756E87]'
                            }`}
                          >
                            {item.shortLabel}
                          </span>
                          <span
                            className={`hidden truncate text-xs font-bold sm:block ${
                              isCurrent ? 'text-[#6D28D9]' : isCompleted ? 'text-[#181627]' : 'text-[#756E87]'
                            }`}
                          >
                            {item.title}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        )}

        <div ref={desktopBodyRef} className={bodyWrapperClass}>
          {successInfo ? (
            <div
              data-testid="submission-confirmation"
              role="status"
              className="rounded-2xl border border-[#16A34A]/25 bg-white p-6"
            >
              <div className="flex items-start gap-3.5">
                <CheckCircle2
                  className="mt-0.5 h-7 w-7 shrink-0 text-[#16A34A]"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-lg font-bold text-[#090A14]">
                      Property Submitted Successfully
                    </h3>
                    <span
                      data-testid="submitted-property-code"
                      className="rounded-lg bg-[#F4F4F7] px-2.5 py-1 text-xs font-semibold text-[#090A14] tabular-nums"
                    >
                      ID: {successInfo.propertyCode}
                    </span>
                  </div>

                  <p className="mt-2.5 text-sm leading-relaxed text-[#525563]">
                    Thank you! Your property has been submitted. Our WithBroker team will review it
                    shortly and publish it on the website.
                  </p>
                  {(successInfo.photoCount > 0 || successInfo.videoCount > 0) && (
                    <p className="mt-1.5 text-xs font-medium text-[#5C5E6B]">
                      Saved{' '}
                      {[
                        successInfo.photoCount > 0
                          ? `${successInfo.photoCount} flat ${successInfo.photoCount === 1 ? 'photo' : 'photos'}`
                          : '',
                        successInfo.videoCount > 0
                          ? `${successInfo.videoCount} flat ${successInfo.videoCount === 1 ? 'video' : 'videos'}`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' and ')}{' '}
                      for review.
                    </p>
                  )}

                  <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
                    <a
                      href={successInfo.whatsAppUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#15803D]"
                    >
                      <WhatsAppIcon className="h-4 w-4 text-white" />
                      <span>Notify Team on WhatsApp</span>
                    </a>
                    <button
                      type="button"
                      onClick={handleResetSubmission}
                      className="h-11 rounded-xl border border-[#090A14]/15 bg-white px-4 text-sm font-semibold text-[#090A14] transition-colors hover:border-[#6D28D9] hover:text-[#6D28D9]"
                    >
                      Submit Another Property
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      className="h-11 rounded-xl px-4 text-sm font-semibold text-[#5C5E6B] hover:text-[#090A14]"
                    >
                      {standalone ? 'Explore WithBroker Website' : 'Close'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <form
              id="post-property-form"
              onSubmit={handleSubmit}
              noValidate
              className={
                standalone
                  ? 'space-y-5 rounded-2xl border border-[#090A14]/9 bg-white p-5 sm:p-7'
                  : 'space-y-5 pb-2'
              }
            >
              {serverError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 sm:text-sm"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{serverError}</span>
                </div>
              )}

              {/* STEP 1: Property Details */}
              {step === 1 && (
                <div className="space-y-4">
                  {/* Listing Mode Switcher */}
                  {!ownerOnly && onSwitchToRoommateForm && (
                    <div
                      role="tablist"
                      aria-label="Choose what to post"
                      className="grid grid-cols-2 gap-1 rounded-xl bg-[#F3EDFF] p-1"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={true}
                        data-testid="switch-to-property-tab"
                        className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-white px-3 text-xs font-semibold text-[#181627] shadow-2xs"
                      >
                        <Building2 className="h-3.5 w-3.5 text-[#6D28D9]" aria-hidden="true" />
                        <span>Full Flat for Rent</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={false}
                        data-testid="switch-to-roommate-tab"
                        onClick={onSwitchToRoommateForm}
                        className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-[#5C5E6B] transition-colors hover:text-[#181627]"
                      >
                        <Users className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Roommate Needed</span>
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <span className="block text-xs font-semibold text-[#2E2642]">
                        Property Type *
                      </span>
                      <div
                        role="group"
                        aria-label="Property type"
                        className="mt-1.5 grid grid-cols-4 gap-1 rounded-xl bg-[#F3EDFF] p-1"
                      >
                        {PROPERTY_TYPES.map((type) => {
                          const selected = form.propertyType === type;
                          return (
                            <button
                              key={type}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => setForm({ ...form, propertyType: type })}
                              className={`h-9 rounded-lg text-xs font-bold transition-all ${
                                selected
                                  ? 'bg-[#6D28D9] text-white shadow-2xs'
                                  : 'text-[#5C5E6B] hover:text-[#181627]'
                              }`}
                            >
                              {type}
                            </button>
                          );
                        })}
                      </div>
                      {errors.propertyType && (
                        <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                          {errors.propertyType}
                        </p>
                      )}
                    </div>

                    <div>
                      <span className="block text-xs font-semibold text-[#2E2642]">
                        Furnishing *
                      </span>
                      <div
                        role="group"
                        aria-label="Furnishing status"
                        className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl bg-[#F3EDFF] p-1"
                      >
                        {FURNISHING_TYPES.map((status) => {
                          const selected = form.furnishingStatus === status;
                          const shortLabel =
                            status === 'Fully Furnished'
                              ? 'Furnished'
                              : status === 'Semi-Furnished'
                                ? 'Semi'
                                : 'Unfurnished';
                          return (
                            <button
                              key={status}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => setForm({ ...form, furnishingStatus: status })}
                              className={`h-9 rounded-lg px-1 text-xs font-bold transition-all ${
                                selected
                                  ? 'bg-[#6D28D9] text-white shadow-2xs'
                                  : 'text-[#5C5E6B] hover:text-[#181627]'
                              }`}
                            >
                              {shortLabel}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <LocationPickerField
                    location={form.location}
                    lat={form.lat}
                    lng={form.lng}
                    locationSource={form.locationSource}
                    error={errors.location}
                    onChange={(nextLoc) =>
                      setForm((prev) => ({
                        ...prev,
                        location: nextLoc.location,
                        lat: nextLoc.lat,
                        lng: nextLoc.lng,
                        locationSource: nextLoc.locationSource,
                        societyName:
                          !prev.societyName.trim() && nextLoc.societyHint
                            ? nextLoc.societyHint
                            : prev.societyName,
                      }))
                    }
                  />

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="sub-society"
                        className="block text-xs font-semibold text-[#2E2642]"
                      >
                        Society / Building Name
                      </label>
                      <input
                        id="sub-society"
                        type="text"
                        value={form.societyName}
                        onChange={(e) => setForm({ ...form, societyName: e.target.value })}
                        placeholder="e.g. Arihant Niwara, Kamal Nagar"
                        className={FIELD_CLASS}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="sub-available-from"
                        className="block text-xs font-semibold text-[#2E2642]"
                      >
                        Available From *
                      </label>
                      <input
                        id="sub-available-from"
                        type="date"
                        value={form.availableFrom}
                        onChange={(e) => setForm({ ...form, availableFrom: e.target.value })}
                        aria-invalid={Boolean(errors.availableFrom)}
                        className={FIELD_CLASS}
                      />
                      {errors.availableFrom && (
                        <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                          {errors.availableFrom}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Rent / Deposit / Brokerage */}
                  <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
                    <div>
                      <label
                        htmlFor="sub-rent"
                        className="block text-xs font-semibold text-[#2E2642]"
                      >
                        Monthly Rent (₹) *
                      </label>
                      <input
                        id="sub-rent"
                        type="number"
                        inputMode="numeric"
                        min={1000}
                        step={500}
                        value={form.monthlyRent}
                        onChange={(e) => setForm({ ...form, monthlyRent: e.target.value })}
                        placeholder="e.g. 16000"
                        aria-invalid={Boolean(errors.monthlyRent)}
                        className={`${FIELD_CLASS} tabular-nums`}
                      />
                      {errors.monthlyRent && (
                        <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                          {errors.monthlyRent}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="sub-deposit"
                        className="block text-xs font-semibold text-[#2E2642]"
                      >
                        Deposit (₹) *
                      </label>
                      <input
                        id="sub-deposit"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        step={1000}
                        value={form.securityDeposit}
                        onChange={(e) => setForm({ ...form, securityDeposit: e.target.value })}
                        placeholder="e.g. 35000"
                        aria-invalid={Boolean(errors.securityDeposit)}
                        className={`${FIELD_CLASS} tabular-nums`}
                      />
                      {errors.securityDeposit && (
                        <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                          {errors.securityDeposit}
                        </p>
                      )}
                    </div>

                    <div className="col-span-2 sm:col-span-1">
                      <div className="flex items-center justify-between gap-1">
                        <label
                          htmlFor="sub-brokerage"
                          className="block text-xs font-semibold text-[#2E2642]"
                        >
                          Brokerage (₹)
                        </label>
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, brokerageAmount: '0' })}
                          className="text-[11px] font-bold text-[#6D28D9] hover:underline"
                        >
                          Set ₹0
                        </button>
                      </div>
                      <input
                        id="sub-brokerage"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        step={500}
                        value={form.brokerageAmount}
                        onChange={(e) => setForm({ ...form, brokerageAmount: e.target.value })}
                        placeholder="0 for No Brokerage"
                        aria-invalid={Boolean(errors.brokerageAmount)}
                        className={`${FIELD_CLASS} tabular-nums`}
                      />
                      {errors.brokerageAmount && (
                        <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                          {errors.brokerageAmount}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 2: Photos & Amenities */}
              {step === 2 && (
                <div className="space-y-5">
                  {/* Flat Photos */}
                  <div>
                    <label htmlFor="sub-photos" className="block text-xs font-semibold text-[#2E2642]">
                      Flat Photos (Up to 8)
                    </label>
                    <p className="mt-0.5 text-[11px] text-[#5C5E6B]">
                      Clear daytime photos help tenants shortlist your flat faster.
                    </p>
                    <div className="mt-2 rounded-xl border border-dashed border-[#6D28D9]/30 bg-[#F8F7FA] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <label
                          htmlFor="sub-photos"
                          className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-[#6D28D9]/35 bg-white px-4 text-xs font-semibold text-[#6D28D9] transition-colors hover:bg-[#F3ECFE]"
                        >
                          <ImagePlus className="h-4 w-4" aria-hidden="true" />
                          <span>Add Photos ({selectedPhotos.length}/8)</span>
                        </label>
                        <input
                          id="sub-photos"
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={handlePhotoChange}
                          className="sr-only"
                        />
                        {selectedPhotos.length > 0 && (
                          <button
                            type="button"
                            onClick={clearPhotos}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#5C5E6B] hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Clear all</span>
                          </button>
                        )}
                      </div>

                      {errors.photos && (
                        <p role="alert" className="mt-2 text-xs font-medium text-red-600">
                          {errors.photos}
                        </p>
                      )}

                      {selectedPhotos.length > 0 && (
                        <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                          {selectedPhotos.map((item, idx) => (
                            <div
                              key={item.previewUrl}
                              className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-[#181627]/10 bg-white"
                            >
                              <img
                                src={item.previewUrl}
                                alt={`Upload preview ${idx + 1}`}
                                decoding="async"
                                className="h-full w-full object-cover"
                              />
                              <button
                                type="button"
                                onClick={() => removePhoto(idx)}
                                aria-label={`Remove photo ${idx + 1}`}
                                className="absolute top-1 right-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#181627]/75 text-white hover:bg-red-600"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Tour Videos */}
                  <div>
                    <label htmlFor="sub-videos" className="block text-xs font-semibold text-[#2E2642]">
                      Flat Tour Videos (Optional · Up to {MAX_VIDEO_COUNT} · Max 8 MB each)
                    </label>
                    <div className="mt-1.5 rounded-xl border border-dashed border-[#181627]/18 bg-[#FAFAFC] p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <label
                          htmlFor="sub-videos"
                          className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-[#181627]/14 bg-white px-4 text-xs font-semibold text-[#181627] transition-colors hover:border-[#6D28D9] hover:text-[#6D28D9]"
                        >
                          <Video className="h-4 w-4 text-[#6D28D9]" aria-hidden="true" />
                          <span>
                            Add Videos ({selectedVideos.length}/{MAX_VIDEO_COUNT})
                          </span>
                        </label>
                        <input
                          id="sub-videos"
                          type="file"
                          accept={VIDEO_FILE_ACCEPT}
                          multiple
                          onChange={handleVideoChange}
                          className="sr-only"
                        />
                        {selectedVideos.length > 0 && (
                          <button
                            type="button"
                            onClick={clearVideos}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#5C5E6B] hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Clear videos</span>
                          </button>
                        )}
                      </div>

                      {errors.videos && (
                        <p role="alert" className="mt-2 text-xs font-medium text-red-600">
                          {errors.videos}
                        </p>
                      )}

                      {selectedVideos.length > 0 && (
                        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          {selectedVideos.map((item, idx) => (
                            <div
                              key={item.previewUrl}
                              data-testid={`selected-video-preview-${idx}`}
                              className="overflow-hidden rounded-xl border border-[#090A14]/10 bg-white"
                            >
                              <div className="relative aspect-video bg-[#181627]">
                                <video
                                  src={item.previewUrl}
                                  controls
                                  playsInline
                                  muted
                                  preload="metadata"
                                  className="h-full w-full object-contain"
                                />
                                <button
                                  type="button"
                                  onClick={() => removeVideo(idx)}
                                  aria-label={`Remove video ${idx + 1}`}
                                  className="absolute top-1.5 right-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#090A14]/80 text-white hover:bg-red-600"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] text-[#5C5E6B]">
                                <span className="truncate font-medium text-[#090A14]">
                                  {item.file.name}
                                </span>
                                <span className="shrink-0 tabular-nums">
                                  {formatFileSize(item.file.size)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Key Amenities */}
                  <div>
                    <span className="block text-xs font-semibold text-[#2E2642]">
                      Amenities &amp; Facilities
                    </span>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {FACILITY_CHOICES.map((facility) => {
                        const checked = form.facilities.includes(facility);
                        return (
                          <button
                            key={facility}
                            type="button"
                            onClick={() => toggleFacility(facility)}
                            aria-pressed={checked}
                            className={`min-h-[36px] rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                              checked
                                ? 'border-[#6D28D9] bg-[#6D28D9] text-white'
                                : 'border-[#181627]/12 bg-white text-[#463F59] hover:border-[#6D28D9]/45'
                            }`}
                          >
                            {facility}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Description */}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="sub-description"
                        className="text-xs font-semibold text-[#2E2642]"
                      >
                        Description{' '}
                        <span className="font-normal text-[#5C5E6B]">(Auto-filled · Editable)</span>
                      </label>
                      {descriptionEdited && (
                        <button
                          type="button"
                          onClick={() => {
                            setDescriptionEdited(false);
                            setForm((prev) => ({ ...prev, description: '' }));
                          }}
                          className="text-xs font-semibold text-[#6D28D9] hover:underline"
                        >
                          Reset to Auto-Fill
                        </button>
                      )}
                    </div>
                    <textarea
                      id="sub-description"
                      rows={3}
                      value={displayedDescription}
                      onChange={(e) => {
                        setDescriptionEdited(true);
                        setForm({ ...form, description: e.target.value });
                      }}
                      placeholder="Automatically generated from your flat details — customize if needed."
                      aria-invalid={Boolean(errors.description)}
                      className="mt-1.5 w-full rounded-xl border border-[#181627]/10 bg-[#F8F7FA] p-3.5 text-base leading-relaxed text-[#090A14] transition-colors hover:bg-[#F1EEF7] focus:border-[#6D28D9] focus:bg-white focus:outline-none sm:text-sm"
                    />
                    {errors.description && (
                      <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                        {errors.description}
                      </p>
                    )}
                  </div>

                  {/* Optional Specs Accordion */}
                  <div>
                    <button
                      type="button"
                      aria-expanded={showMoreSpecs}
                      onClick={() => setShowMoreSpecs((prev) => !prev)}
                      className="flex w-full items-center justify-between rounded-xl bg-[#F4F2F8] px-3.5 py-2.5 text-left text-xs font-semibold text-[#181627] transition-colors hover:bg-[#ECE8F4]"
                    >
                      <span>More Specs (Optional: Bathrooms, Floor, Carpet Area)</span>
                      {showMoreSpecs ? (
                        <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                      )}
                    </button>

                    {showMoreSpecs && (
                      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
                        <div>
                          <label
                            htmlFor="sub-bathrooms"
                            className="block text-xs font-medium text-[#5C5E6B]"
                          >
                            Bathrooms
                          </label>
                          <input
                            id="sub-bathrooms"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={10}
                            value={form.bathrooms}
                            onChange={(e) => setForm({ ...form, bathrooms: e.target.value })}
                            className={`${FIELD_CLASS} tabular-nums`}
                          />
                          {errors.bathrooms && (
                            <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                              {errors.bathrooms}
                            </p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="sub-balconies"
                            className="block text-xs font-medium text-[#5C5E6B]"
                          >
                            Balconies
                          </label>
                          <input
                            id="sub-balconies"
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={10}
                            value={form.balconies}
                            onChange={(e) => setForm({ ...form, balconies: e.target.value })}
                            className={`${FIELD_CLASS} tabular-nums`}
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="sub-floor"
                            className="block text-xs font-medium text-[#5C5E6B]"
                          >
                            Floor No.
                          </label>
                          <input
                            id="sub-floor"
                            type="text"
                            value={form.floorNumber}
                            onChange={(e) => setForm({ ...form, floorNumber: e.target.value })}
                            placeholder="e.g. 2"
                            className={FIELD_CLASS}
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="sub-total-floors"
                            className="block text-xs font-medium text-[#5C5E6B]"
                          >
                            Total Floors
                          </label>
                          <input
                            id="sub-total-floors"
                            type="text"
                            value={form.totalFloors}
                            onChange={(e) => setForm({ ...form, totalFloors: e.target.value })}
                            placeholder="e.g. 5"
                            className={FIELD_CLASS}
                          />
                        </div>

                        <div className="col-span-2 sm:col-span-1">
                          <label
                            htmlFor="sub-carpet"
                            className="block text-xs font-medium text-[#5C5E6B]"
                          >
                            Carpet Area
                          </label>
                          <input
                            id="sub-carpet"
                            type="text"
                            value={form.carpetArea}
                            onChange={(e) => setForm({ ...form, carpetArea: e.target.value })}
                            placeholder="e.g. 620 Sq.Ft."
                            className={FIELD_CLASS}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 3: Contact Details, Consent & Submission */}
              {step === 3 && (
                <div className="space-y-4">
                  {/* Compact Summary Preview */}
                  <div className="rounded-xl border border-[#6D28D9]/18 bg-[#F6F1FE] p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-[#181627]">
                        {form.propertyType} · {form.furnishingStatus}
                      </span>
                      <span className="font-bold text-[#6D28D9] tabular-nums">
                        {numericRent > 0 ? `${formatINR(numericRent)}/mo` : 'Rent not set'}
                      </span>
                    </div>
                    <p className="mt-1 text-[#4B4460]">
                      {form.location || 'Location pending'}
                      {form.societyName ? ` · ${form.societyName}` : ''}
                    </p>
                    <p className="mt-1 text-[#5C5E6B] tabular-nums">
                      Deposit: {formatINR(numericDeposit)} · Brokerage:{' '}
                      {numericBrokerage === 0 ? 'Zero' : formatINR(numericBrokerage)} ·{' '}
                      {selectedPhotos.length} {selectedPhotos.length === 1 ? 'photo' : 'photos'}
                      {selectedVideos.length > 0
                        ? ` · ${selectedVideos.length} ${selectedVideos.length === 1 ? 'video' : 'videos'}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-[#181627]">
                      {ownerOnly ? 'Owner Contact Details' : 'Your Contact Details'}
                    </h3>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5C5E6B]">
                      <Lock className="h-3 w-3 text-[#6D28D9]" aria-hidden="true" />
                      <span>Private · Admin Only</span>
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#5C5E6B]">
                    Your number stays private for admin verification. Tenants always contact WithBroker
                    ({WHATSAPP_NUMBER_DISPLAY}).
                  </p>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <span className="block text-xs font-semibold text-[#2E2642]">
                        Listing By *
                      </span>
                      {ownerOnly ? (
                        <div className="mt-1.5 flex h-11 items-center gap-2 rounded-xl bg-[#F4F2F8] px-3.5 text-xs font-semibold text-[#181627]">
                          <CheckCircle2
                            className="h-4 w-4 shrink-0 text-[#6D28D9]"
                            aria-hidden="true"
                          />
                          <span>Direct Property Owner</span>
                        </div>
                      ) : (
                        <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-xl bg-[#F3EDFF] p-1">
                          {(['Owner', 'Broker'] as const).map((role) => (
                            <button
                              key={role}
                              type="button"
                              aria-pressed={form.submitterRole === role}
                              onClick={() => setForm({ ...form, submitterRole: role })}
                              className={`h-9 rounded-lg text-xs font-bold transition-all ${
                                form.submitterRole === role
                                  ? 'bg-[#6D28D9] text-white shadow-2xs'
                                  : 'text-[#5C5E6B] hover:text-[#181627]'
                              }`}
                            >
                              {role}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="sub-name"
                        className="block text-xs font-semibold text-[#2E2642]"
                      >
                        Full Name *
                      </label>
                      <input
                        id="sub-name"
                        type="text"
                        autoComplete="name"
                        value={form.name}
                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                        placeholder="e.g. Amit Deshmukh"
                        aria-invalid={Boolean(errors.name)}
                        className={FIELD_CLASS}
                      />
                      {errors.name && (
                        <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                          {errors.name}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="sub-mobile"
                        className="block text-xs font-semibold text-[#2E2642]"
                      >
                        Mobile Number *
                      </label>
                      <input
                        id="sub-mobile"
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel"
                        value={form.mobile}
                        onChange={(e) => handleMobileChange(e.target.value)}
                        placeholder="10-digit mobile number"
                        aria-invalid={Boolean(errors.mobile)}
                        className={`${FIELD_CLASS} tabular-nums`}
                      />
                      {errors.mobile && (
                        <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                          {errors.mobile}
                        </p>
                      )}
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="sub-whatsapp"
                          className="block text-xs font-semibold text-[#2E2642]"
                        >
                          WhatsApp Number *
                        </label>
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-[#6D28D9]">
                          <input
                            type="checkbox"
                            checked={sameAsMobile}
                            onChange={(e) => handleSameAsMobileToggle(e.target.checked)}
                            className="h-3.5 w-3.5 rounded accent-[#6D28D9]"
                          />
                          <span>Same as mobile</span>
                        </label>
                      </div>
                      <input
                        id="sub-whatsapp"
                        type="tel"
                        inputMode="numeric"
                        disabled={sameAsMobile}
                        value={sameAsMobile ? form.mobile : form.whatsapp}
                        onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                        placeholder="10-digit WhatsApp number"
                        aria-invalid={Boolean(errors.whatsapp)}
                        className={`${FIELD_CLASS} tabular-nums disabled:opacity-60`}
                      />
                      {errors.whatsapp && (
                        <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                          {errors.whatsapp}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Verification Consent */}
                  <div className="rounded-xl border border-[#181627]/10 bg-[#FAF9FC] p-3.5">
                    <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-[#3F3A52]">
                      <input
                        type="checkbox"
                        checked={consentAccepted}
                        onChange={(e) => {
                          setConsentAccepted(e.target.checked);
                          if (e.target.checked) setConsentError(null);
                        }}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[#6D28D9]"
                      />
                      <span>
                        I confirm these rental details are genuine and authorize WithBroker to
                        review and publish this property listing on withbrokers.in. My contact
                        number remains private for admin verification.
                      </span>
                    </label>
                    {consentError && (
                      <p role="alert" className="mt-2 text-xs font-medium text-red-600">
                        {consentError}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </form>
          )}
        </div>

        {/* Sticky Bottom Wizard Navigation & Submit Bar */}
        {!successInfo && (
          <div
            className={
              standalone
                ? 'sticky bottom-0 z-30 shrink-0 border-t border-[#181627]/8 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]'
                : 'sticky bottom-0 z-30 shrink-0 border-t border-[#181627]/8 bg-white px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:static sm:px-6 sm:py-4'
            }
          >
            <div className={standalone ? 'mx-auto w-full max-w-2xl' : ''}>
              {activeStepErrors > 0 && !submitting && (
                <p className="mb-2 text-center text-xs font-semibold text-red-600">
                  Please check {activeStepErrors} highlighted{' '}
                  {activeStepErrors === 1 ? 'field' : 'fields'} before continuing.
                </p>
              )}

              <div className="flex items-center gap-2.5">
                {step > 1 && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handlePrevStep}
                    data-testid="post-wizard-back-btn"
                    className="inline-flex h-12 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#181627]/15 bg-white px-4 text-sm font-semibold text-[#181627] transition-colors hover:border-[#6D28D9] hover:text-[#6D28D9] disabled:opacity-50"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Back</span>
                  </button>
                )}

                {step < 3 ? (
                  <button
                    key="wizard-next-button"
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      handleNextStep();
                    }}
                    data-testid="post-wizard-next-btn"
                    className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#6D28D9] px-6 text-sm font-bold text-white transition-colors hover:bg-[#5412AD]"
                  >
                    <span>
                      {step === 1 ? 'Next: Photos & Amenities' : 'Next: Contact & Submit'}
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    key="wizard-submit-button"
                    type="submit"
                    form="post-property-form"
                    disabled={submitting}
                    data-testid="post-wizard-submit-btn"
                    className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#6D28D9] px-6 text-sm font-bold text-white transition-colors hover:bg-[#5412AD] disabled:opacity-65"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                        <span className="truncate">{submittingStage}</span>
                      </>
                    ) : (
                      <>
                        <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                          {ownerOnly
                            ? 'Submit My Flat Free'
                            : 'Submit Property Free'}
                        </span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
