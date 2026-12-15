import '../src/main.ts';
const lists: Record<string, string[]> = { common: ['chia-short', 'chia-long', 'chia-third', 'unrelated', 'chia-short', 'invalid'], tie: ['tie-one', 'tie-two'], none: ['chia-short', 'unrelated'], partial: ['chia-short', 'chia-long', 'chia-partial'], limit: Array(51).fill('chia-short'), fifty: Array.from({ length: 50 }, (_, i) => i % 2 ? 'chia-long' : 'chia-short'), cancel: Array(50).fill('chia-long') };
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-case]'))
    button.onclick = async () => {
        document.getElementById('mode-batch')!.click();
        const transfer = new DataTransfer();
        for (const [i, name] of lists[button.dataset.case!].entries()) {
            const response = await fetch(new URL(`../test-artifacts/batch/${name}.brep`, import.meta.url));
            const bytes = await response.arrayBuffer();
            if (button.dataset.case === 'fifty')
                new DataView(bytes).setUint32(16, i + 1, true);
            transfer.items.add(new File([bytes], `${i}-${name}.brep`));
        }
        if (button.dataset.case === 'common') {
            const input = document.getElementById('batch-file') as HTMLInputElement;
            input.files = transfer.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
        }
        else
            document.getElementById('batch-dropzone')!.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
    };
