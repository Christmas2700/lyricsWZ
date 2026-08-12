export function buildSlideDraft(slide = {}, normalizeSlide = (value) => value) {
  return normalizeSlide(JSON.parse(JSON.stringify(slide || {})));
}

export function selectSlideForEditingState({
  slideList = [],
  currentEditingIndex = -1,
  slideForm = null,
  nextIndex = 0,
  normalizeSlide = (value) => value
} = {}) {
  const nextSlideList = slideForm && currentEditingIndex >= 0
    ? saveSlideDraftToList(slideList, currentEditingIndex, slideForm, normalizeSlide)
    : slideList;
  const safeNextIndex = Math.min(Math.max(Number(nextIndex) || 0, 0), Math.max(nextSlideList.length - 1, 0));
  return {
    slideList: nextSlideList,
    selectedSlideIndex: safeNextIndex,
    editingSlideIndex: safeNextIndex,
    slideForm: buildSlideDraft(nextSlideList[safeNextIndex] || {}, normalizeSlide)
  };
}

export function getPreviewSlideSource({
  slideList = [],
  previewSlideIndex = 0,
  editingSlideIndex = -1,
  slideForm = null,
  normalizeSlide = (value) => value
} = {}) {
  if (previewSlideIndex === editingSlideIndex && slideForm) {
    return normalizeSlide(slideForm);
  }

  return normalizeSlide(slideList[previewSlideIndex] || slideList[0] || {});
}

export function saveSlideDraftToList(
  slideList = [],
  slideIndex = 0,
  draft = null,
  normalizeSlide = (value) => value
) {
  if (!Array.isArray(slideList) || !draft) return slideList;
  if (slideIndex < 0 || slideIndex >= slideList.length) return slideList;

  const nextSlides = [...slideList];
  nextSlides[slideIndex] = normalizeSlide(draft);
  return nextSlides;
}
