use pyo3::{exceptions::PyValueError, prelude::*, types::PyBytes};

/// Draws the glass of a JSON scene onto RGBA bytes and returns the result.
#[pyfunction]
fn render_rgba<'py>(py: Python<'py>, pixels: &[u8], width: usize, height: usize, scene: &str) -> PyResult<Bound<'py, PyBytes>> {
    let mut result = pixels.to_vec();
    // Other Python threads can run while this one draws.
    py.detach(|| glassform::render_json(&mut result, width, height, scene)).map_err(|error| PyValueError::new_err(error.to_string()))?;
    Ok(PyBytes::new(py, &result))
}

#[pymodule]
fn _glassform(module: &Bound<'_, PyModule>) -> PyResult<()> {
    module.add_function(wrap_pyfunction!(render_rgba, module)?)
}
