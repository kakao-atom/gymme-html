/** Nabídne soubor k uložení. Na telefonu přes nabídku sdílení (Uložit do Souborů), jinak stažením. */
export async function saveFile(name, type, text, { canShare = true } = {}) {
  const file = new File([text], name, { type });
  if (canShare && matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (error) {
      if (error.name === 'AbortError') return false;
      console.warn('Sdílení se nepovedlo, soubor se stáhne', error);
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}
