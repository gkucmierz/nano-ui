/**
 * Shared global Z-index & top-most focus manager for simultaneous `<NanoModal>` windows
 * (both modal dialogs with backdrops and modeless floating resizable windows with `:backdrop="false"`).
 */

const MODAL_STACK_SYMBOL = Symbol.for('@gkucmierz/nano-ui.modal-stack');
export const MODAL_BASE_Z_INDEX = 99999;

const getRegistry = () => {
  if (!globalThis[MODAL_STACK_SYMBOL]) {
    globalThis[MODAL_STACK_SYMBOL] = {
      order: [],
      topZ: MODAL_BASE_Z_INDEX,
    };
  }
  return globalThis[MODAL_STACK_SYMBOL];
};

export const registerModal = (id) => {
  const reg = getRegistry();
  const idx = reg.order.indexOf(id);
  if (idx >= 0) reg.order.splice(idx, 1);
  reg.order.push(id);
  reg.topZ += 1;
  return reg.topZ;
};

export const bringModalToFront = (id) => {
  const reg = getRegistry();
  const idx = reg.order.indexOf(id);
  if (idx === reg.order.length - 1 && idx >= 0) {
    return reg.topZ;
  }
  if (idx >= 0) reg.order.splice(idx, 1);
  reg.order.push(id);
  reg.topZ += 1;
  return reg.topZ;
};

export const unregisterModal = (id) => {
  const reg = getRegistry();
  const idx = reg.order.indexOf(id);
  if (idx >= 0) reg.order.splice(idx, 1);
  if (reg.order.length === 0) {
    reg.topZ = MODAL_BASE_Z_INDEX;
  }
};

export const isTopMostModal = (id) => {
  const reg = getRegistry();
  return reg.order.length > 0 && reg.order[reg.order.length - 1] === id;
};

export const getModalStackOrder = () => [...getRegistry().order];
