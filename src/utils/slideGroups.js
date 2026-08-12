export const DEFAULT_LEGACY_SLIDE_GROUP_TITLE = "默认幻灯片组";
export const DEFAULT_LEGACY_SLIDE_GROUP_ID = "legacy-default-slide-group";

function makeId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function cloneSlideValue(value) {
  if (Array.isArray(value)) return value.map(cloneSlideValue);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, nested]) => [key, cloneSlideValue(nested)])
  );
}

export function createBlankSlidePage({
  pageId = makeId("slide"),
  background = {},
  style = {}
} = {}) {
  return {
    id: pageId,
    type: "自定义",
    title: "",
    content: "",
    background: cloneSlideValue(background),
    style: cloneSlideValue(style),
    elements: [{
      id: `${pageId}-text-1`,
      type: "text",
      role: "text",
      text: "",
      style: cloneSlideValue(style?.slideContent || {})
    }]
  };
}

export function duplicateSlidePage(slide = {}, {
  pageId = makeId("slide"),
  createElementId = (element, index) => `${pageId}-${element?.type || "element"}-${index + 1}`
} = {}) {
  const copy = cloneSlideValue(slide);
  return {
    ...copy,
    id: pageId,
    elements: (Array.isArray(copy.elements) ? copy.elements : []).map((element, index) => ({
      ...element,
      id: createElementId(element, index)
    }))
  };
}

function normalizePage(slide = {}, normalizeSlide = (value) => value, fallbackId = "") {
  return normalizeSlide({
    id: slide.id || fallbackId || makeId("slide"),
    type: slide.type || "自定义",
    title: slide.title || "",
    content: slide.content || "",
    ...slide
  });
}

function normalizeGroup(group = {}, index = 0, normalizeSlide = (value) => value) {
  const groupId = group.id || (index === 0
    ? DEFAULT_LEGACY_SLIDE_GROUP_ID
    : `legacy-slide-group-${index + 1}`);
  const pages = Array.isArray(group.pages) && group.pages.length > 0
    ? group.pages.map((page, pageIndex) => normalizePage(
        page,
        normalizeSlide,
        `${groupId}-page-${pageIndex + 1}`
      ))
    : [normalizePage({}, normalizeSlide, `${groupId}-page-1`)];
  const savedGroupName = typeof group.title === "string" ? group.title.trim() : "";
  const groupName = !savedGroupName || savedGroupName === "默认标题"
    ? DEFAULT_LEGACY_SLIDE_GROUP_TITLE
    : savedGroupName;

  return {
    ...group,
    id: groupId,
    title: groupName,
    pages
  };
}

export function normalizeSlideGroupsData(data = {}, normalizeSlide = (value) => value) {
  if (Array.isArray(data.slideGroups) && data.slideGroups.length > 0) {
    return data.slideGroups.map((group, index) => normalizeGroup(group, index, normalizeSlide));
  }

  const slides = Array.isArray(data.slides) && data.slides.length > 0 ? data.slides : [{}];
  return [
    normalizeGroup(
      {
        title: DEFAULT_LEGACY_SLIDE_GROUP_TITLE,
        pages: slides
      },
      0,
      normalizeSlide
    )
  ];
}

export function flattenSlideGroups(groups = []) {
  return (Array.isArray(groups) ? groups : []).flatMap((group) =>
    Array.isArray(group.pages) ? group.pages : []
  );
}

export function getSafeSlideGroupIndex(groups = [], index = 0) {
  if (!Array.isArray(groups) || groups.length === 0) return 0;
  return Math.min(Math.max(Number(index) || 0, 0), groups.length - 1);
}

export function getSafeSlidePageIndex(groups = [], groupIndex = 0, pageIndex = 0) {
  const group = groups[getSafeSlideGroupIndex(groups, groupIndex)];
  const pageCount = Math.max(group?.pages?.length || 0, 1);
  return Math.min(Math.max(Number(pageIndex) || 0, 0), pageCount - 1);
}

export function getFlatSlideIndexFromGroupPage(groups = [], groupIndex = 0, pageIndex = 0) {
  const safeGroupIndex = getSafeSlideGroupIndex(groups, groupIndex);
  let offset = 0;
  for (let index = 0; index < safeGroupIndex; index += 1) {
    offset += Array.isArray(groups[index]?.pages) ? groups[index].pages.length : 0;
  }
  return offset + getSafeSlidePageIndex(groups, safeGroupIndex, pageIndex);
}

export function getGroupPageForFlatSlideIndex(groups = [], flatIndex = 0) {
  let remaining = Math.max(Number(flatIndex) || 0, 0);
  for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
    const pageCount = groups[groupIndex]?.pages?.length || 0;
    if (remaining < pageCount) {
      return { groupIndex, pageIndex: remaining, flatIndex: Math.max(Number(flatIndex) || 0, 0) };
    }
    remaining -= pageCount;
  }

  const groupIndex = getSafeSlideGroupIndex(groups, groups.length - 1);
  return {
    groupIndex,
    pageIndex: getSafeSlidePageIndex(groups, groupIndex, Number.MAX_SAFE_INTEGER),
    flatIndex: Math.max(Number(flatIndex) || 0, 0)
  };
}

export function getSlideGroupPageIndicator(groups = [], flatIndex = 0) {
  const location = getGroupPageForFlatSlideIndex(groups, flatIndex);
  const total = Math.max(groups[location.groupIndex]?.pages?.length || 0, 1);
  const current = Math.min(location.pageIndex + 1, total);
  return {
    ...location,
    current,
    total,
    label: `${current}/${total}`
  };
}

export function getSlideGroupIndexById(groups = [], groupId, fallbackIndex = 0) {
  const matchedIndex = Array.isArray(groups)
    ? groups.findIndex((group) => group.id === groupId)
    : -1;
  return matchedIndex >= 0 ? matchedIndex : getSafeSlideGroupIndex(groups, fallbackIndex);
}

export function normalizeSlideProjectionMode(mode) {
  if (mode === "slideGroupTitle") return "slide";
  return ["songTitle", "lyric", "slide", "blank", "countdown"].includes(mode)
    ? mode
    : "blank";
}

export function normalizeSlidePagePreviewState(state, fallbackSlideIndex = 0) {
  if (state?.mode !== "slideGroupTitle") return state;
  return {
    mode: "slide",
    songId: null,
    lyricIndex: -1,
    lyricPageIndex: -1,
    lyricPageLineIndexes: [],
    lyricLines: [],
    slideIndex: Number.isInteger(state.slideIndex) ? state.slideIndex : fallbackSlideIndex
  };
}

export function replaceSlideAtFlatIndex(groups = [], flatIndex = 0, slide, normalizeSlide = (value) => value) {
  const location = getGroupPageForFlatSlideIndex(groups, flatIndex);
  return groups.map((group, groupIndex) => {
    if (groupIndex !== location.groupIndex) return group;
    const pages = [...(group.pages || [])];
    pages[location.pageIndex] = normalizePage(slide, normalizeSlide);
    return { ...group, pages };
  });
}

export function insertSlidePage(groups = [], { groupIndex = 0, pageIndex = 0, slide = {} } = {}, normalizeSlide = (value) => value) {
  const safeGroupIndex = getSafeSlideGroupIndex(groups, groupIndex);
  return groups.map((group, index) => {
    if (index !== safeGroupIndex) return group;
    const pages = [...(group.pages || [])];
    const insertIndex = Math.min(Math.max((Number(pageIndex) || 0) + 1, 0), pages.length);
    pages.splice(insertIndex, 0, normalizePage(slide, normalizeSlide));
    return { ...group, pages };
  });
}

export function removeSlidePage(groups = [], { groupIndex = 0, pageIndex = 0 } = {}) {
  const safeGroupIndex = getSafeSlideGroupIndex(groups, groupIndex);
  return groups.map((group, index) => {
    if (index !== safeGroupIndex) return group;
    const pages = [...(group.pages || [])];
    if (pages.length <= 1) return group;
    pages.splice(getSafeSlidePageIndex(groups, safeGroupIndex, pageIndex), 1);
    return { ...group, pages };
  });
}

export function moveSlidePage(groups = [], { groupIndex = 0, pageIndex = 0, direction = 0 } = {}) {
  const safeGroupIndex = getSafeSlideGroupIndex(groups, groupIndex);
  return groups.map((group, index) => {
    if (index !== safeGroupIndex) return group;
    const pages = [...(group.pages || [])];
    const from = getSafeSlidePageIndex(groups, safeGroupIndex, pageIndex);
    const to = Math.min(Math.max(from + Math.sign(direction), 0), pages.length - 1);
    if (from === to) return group;
    const [page] = pages.splice(from, 1);
    pages.splice(to, 0, page);
    return { ...group, pages };
  });
}

export function moveSlideGroup(groups = [], { groupIndex = 0, direction = 0 } = {}) {
  const from = getSafeSlideGroupIndex(groups, groupIndex);
  const to = Math.min(Math.max(from + Math.sign(direction), 0), groups.length - 1);
  if (from === to) return groups;
  const nextGroups = [...groups];
  const [group] = nextGroups.splice(from, 1);
  nextGroups.splice(to, 0, group);
  return nextGroups;
}
