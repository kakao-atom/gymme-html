/** Enter ve formuláři série skočí na další pole, na posledním zavře klávesnici. */
export function jumpOnEnter(root) {
  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing || !event.target.matches('.set-input')) return;
    event.preventDefault();
    const inputs = [...root.querySelectorAll('.set-input')];
    const next = inputs[inputs.indexOf(event.target) + 1];
    if (!next) {
      event.target.blur();
      return;
    }
    next.focus();
    next.select();
  });
}
