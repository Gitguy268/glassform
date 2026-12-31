//! C interface to glassform. The header is `bindings/c/glassform.h`.
use glassform::Error;
use std::{ffi::CStr, os::raw::c_char, panic::AssertUnwindSafe, slice};

const OK: i32 = 0;
const BAD_SIZE: i32 = 1;
const BAD_SCENE: i32 = 2;
const BAD_ARGUMENT: i32 = 3;
const INTERNAL: i32 = 4;

/// Draws the glass of a JSON scene onto RGBA pixels, in place.
///
/// Returns 0, or an error code with a message in `error` (cut to fit, always ended by a zero byte).
///
/// # Safety
/// `pixels` must hold `pixels_len` bytes and `error` `error_size` bytes, both writable; `scene` must
/// end with a zero byte. `error` may be null.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn glassform_render(
    pixels: *mut u8,
    pixels_len: usize,
    width: usize,
    height: usize,
    scene: *const c_char,
    error: *mut c_char,
    error_size: usize,
) -> i32 {
    let (code, message) = if pixels.is_null() || scene.is_null() || pixels_len > isize::MAX as usize {
        (BAD_ARGUMENT, "pixels and scene must not be null".to_string())
    } else {
        // SAFETY: the caller promises valid pointers, and null was ruled out above.
        let (pixels, scene) = unsafe { (slice::from_raw_parts_mut(pixels, pixels_len), CStr::from_ptr(scene)) };
        // A panic must not cross into the calling language.
        match std::panic::catch_unwind(AssertUnwindSafe(|| match scene.to_str() {
            Ok(scene) => glassform::render_json(pixels, width, height, scene),
            Err(_) => Err(Error::Scene("the text is not UTF-8".into())),
        })) {
            Ok(Ok(())) => (OK, String::new()),
            Ok(Err(problem)) => (if matches!(problem, Error::Size { .. }) { BAD_SIZE } else { BAD_SCENE }, problem.to_string()),
            Err(_) => (INTERNAL, "internal error".to_string()),
        }
    };
    if !error.is_null() && error_size > 0 {
        let mut length = message.len().min(error_size - 1);
        while !message.is_char_boundary(length) {
            length -= 1;
        }
        // SAFETY: `length + 1` bytes fit in the caller's buffer.
        unsafe {
            std::ptr::copy_nonoverlapping(message.as_ptr(), error.cast::<u8>(), length);
            *error.add(length) = 0;
        }
    }
    code
}

/// Memory for a WebAssembly host to put pixels and text in; null when there is none left.
/// Freed with the instance.
#[cfg(target_arch = "wasm32")]
#[unsafe(no_mangle)]
pub extern "C" fn glassform_alloc(size: usize) -> *mut u8 {
    let mut memory: Vec<u8> = Vec::new();
    if memory.try_reserve_exact(size).is_err() {
        return std::ptr::null_mut();
    }
    memory.leak().as_mut_ptr()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn call(pixels: &mut [u8], width: usize, scene: &CStr, room: usize) -> (i32, String) {
        let mut error = vec![1 as c_char; room.max(1)];
        // SAFETY: the pointers come from live slices of the given length.
        let code = unsafe { glassform_render(pixels.as_mut_ptr(), pixels.len(), width, 40, scene.as_ptr(), error.as_mut_ptr(), room) };
        // SAFETY: the function ends the message with a zero byte.
        (code, if room == 0 { String::new() } else { unsafe { CStr::from_ptr(error.as_ptr()) }.to_str().unwrap().to_string() })
    }

    #[test]
    fn draws_and_reports_errors() {
        let scene = c"{\"shapes\":[{\"x\":10,\"y\":10,\"w\":40,\"h\":20}]}";
        let mut pixels = vec![100; 60 * 40 * 4];
        assert_eq!(call(&mut pixels, 60, scene, 64), (OK, String::new()));
        assert!(pixels.iter().any(|v| *v != 100));
        assert_eq!(call(&mut pixels, 61, scene, 64).0, BAD_SIZE);
        assert_eq!(call(&mut pixels, 60, c"{", 200).0, BAD_SCENE);
        assert_eq!(call(&mut pixels, 60, c"{", 8), (BAD_SCENE, "invalid".into()));
        assert_eq!(call(&mut pixels, 60, c"{\"appearance\":\"\xc3\xa9\xc3\xa9\"}", 34).0, BAD_SCENE);
        assert_eq!(call(&mut pixels, 60, c"{", 0).0, BAD_SCENE);
        // SAFETY: null pointers are answered with an error.
        assert_eq!(unsafe { glassform_render(std::ptr::null_mut(), 0, 0, 0, scene.as_ptr(), std::ptr::null_mut(), 0) }, BAD_ARGUMENT);
    }
}
