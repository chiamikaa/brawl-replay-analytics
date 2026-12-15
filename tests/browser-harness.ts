// Development-only integration harness. Simulates browser file/drop events;
// does not verify a native OS picker or a physical pointer drag.
import '../src/main.ts';
for (const button of document.querySelectorAll<HTMLButtonElement>('#test-controls button')) {
    button.onclick = async () => {
        const name = button.dataset.file!;
        const response = await fetch(new URL(`../test-artifacts/${name}`, import.meta.url));
        const file = new File([await response.blob()], name);
        const transfer = new DataTransfer();
        transfer.items.add(file);
        if (button.dataset.event === 'drop') {
            document.getElementById('dropzone')!.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
        }
        else {
            const input = document.getElementById('file') as HTMLInputElement;
            input.files = transfer.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
        }
    };
}
