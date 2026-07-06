import Swal from 'sweetalert2';
import 'sweetalert2/dist/sweetalert2.min.css';

export function showLoadingAlert(title = 'Cargando', text = 'Procesando solicitud...') {
  Swal.fire({
    title,
    text,
    allowOutsideClick: false,
    allowEscapeKey: false,
    showConfirmButton: false,
    didOpen: () => {
      Swal.showLoading();
    }
  });
}

export function closeLoadingAlert() {
  Swal.close();
}

export function showSuccessAlert(title = 'Listo', text = 'Operacion completada') {
  return Swal.fire({
    icon: 'success',
    title,
    text,
    timer: 1800,
    showConfirmButton: false
  });
}

export function showErrorAlert(title = 'Error', text = 'No se pudo completar la operacion') {
  return Swal.fire({
    icon: 'error',
    title,
    text,
    confirmButtonText: 'Aceptar'
  });
}

export function showInfoToast(title) {
  return Swal.fire({
    toast: true,
    position: 'top-end',
    icon: 'info',
    title,
    showConfirmButton: false,
    timer: 1800,
    timerProgressBar: true
  });
}
